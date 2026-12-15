require "test_helper"

class HereChannelTest < ActionCable::Channel::TestCase
  setup do
    @world = World.create!(name: "Streamed")
    @surface = @world.coord_maps.create!(name: "Surface", axes: "xyz")
    @caves = @world.coord_maps.create!(name: "Caves", axes: "xyz")
    stub_connection
  end

  def subscribe_to_world
    subscribe(world: @world.friendly_url)
  end

  test "subscribing streams the position and says where things stand" do
    @world.update!(here: { x: 1, y: 2, z: 3, yaw: 0, map_id: @surface.id })
    subscribe_to_world

    assert subscription.confirmed?
    assert_has_stream "here_#{@world.friendly_url}"
    assert_equal 1.0, transmissions.last["here"]["x"]
  end

  test "subscribing also says which kinds of entity are wanted" do
    @world.stream!(item: true)
    subscribe_to_world

    assert_equal({ "mob" => true, "item" => true, "other" => false }, transmissions.last["streaming"])
  end

  test "subscribing also says what to remind about" do
    @world.reminders.create!(search: "player:alchemiblu", message: "Run /allowall!")
    subscribe_to_world

    assert_equal ["Run /allowall!"], transmissions.last["reminders"].map { |reminder| reminder["message"] }
  end

  test "a pushed position is stored and broadcast back so the sender knows" do
    subscribe_to_world

    assert_broadcasts("here_#{@world.friendly_url}", 1) do
      perform :push, "coords" => "410 74 -2558", "yaw" => -90, "map" => "surface"
    end

    assert_equal [410, 74, -2558], @world.reload.slice(:here_x, :here_y, :here_z).values.map(&:to_i)
    assert_equal(-90, @world.here_yaw)
    assert_equal @surface.id, @world.here_map_id
  end

  test "naming a map is how you move between the world's maps" do
    subscribe_to_world
    perform :push, "x" => 1, "z" => 1, "map" => "surface"
    assert_equal @surface.id, @world.reload.here_map_id

    perform :push, "x" => 2, "z" => 2, "map" => "caves"

    assert_equal @caves.id, @world.reload.here_map_id, "you are on the other map now"
  end

  test "a push that names no map leaves you on the one you were on" do
    subscribe_to_world
    perform :push, "x" => 1, "z" => 1, "map" => "caves"

    perform :push, "x" => 5, "z" => 5

    assert_equal @caves.id, @world.reload.here_map_id
    assert_equal 5.0, @world.here_x
  end

  test "with nothing said at all it falls to the world's first map" do
    subscribe_to_world
    perform :push, "x" => 1, "z" => 1

    assert_equal @surface.id, @world.reload.here_map_id
  end

  test "a map this world does not have is refused, and the sender told why" do
    elsewhere = CoordMap.create!(name: "Somewhere Else", axes: "xyz")
    subscribe_to_world

    perform :push, "x" => 1, "z" => 1, "map" => elsewhere.friendly_url

    assert_nil @world.reload.here, "nothing was taken"
    assert_match(/is not a map in Streamed/, transmissions.last["error"])
  end

  test "a push with no position is refused, and the sender told why" do
    subscribe_to_world

    perform :push, "yaw" => 90

    assert_nil @world.reload.here
    assert_match(/needs a position/, transmissions.last["error"])
  end

  test "the complaint goes to the sender only - the broadcast is just position and what to stream" do
    subscribe_to_world
    perform :push, "x" => 1, "z" => 1

    assert_broadcasts("here_#{@world.friendly_url}", 1) do
      perform :push, "yaw" => 90
    end

    expected = { "here" => @world.reload.here.as_json, "streaming" => @world.streaming.as_json }
    assert_equal(expected, broadcasts("here_#{@world.friendly_url}").last.then { |m| JSON.parse(m) })
  end

  test "a stale push is not an error, it is just superseded" do
    subscribe_to_world
    perform :push, "x" => 5, "z" => 5, "at" => (Time.current.to_f * 1000).round
    before = transmissions.length

    perform :push, "x" => 9, "z" => 9, "at" => 1000

    assert_equal before, transmissions.length, "nothing is said about it"
    assert_equal 5.0, @world.reload.here_x
  end

  test "only the newest is kept - a message from before is dropped" do
    subscribe_to_world
    perform :push, "x" => 5, "z" => 5
    settled = @world.reload.here_at

    perform :push, "x" => 99, "z" => 99, "at" => (1.hour.ago.to_f * 1000).round

    assert_equal 5.0, @world.reload.here_x, "a message from earlier cannot rewind you"
    assert_equal settled, @world.here_at
  end

  # Messages on one connection are handled concurrently, so the order they are
  # dealt with is not the order they were sent in
  test "handled out of order, the newest still wins" do
    subscribe_to_world
    stamps = 5.times.map { |n| ((Time.current + n.seconds).to_f * 1000).round }

    perform :push, "x" => 500, "z" => 0, "at" => stamps[4]
    perform :push, "x" => 200, "z" => 0, "at" => stamps[1]
    perform :push, "x" => 100, "z" => 0, "at" => stamps[0]
    perform :push, "x" => 300, "z" => 0, "at" => stamps[2]

    assert_equal 500.0, @world.reload.here_x, "the one sent last is where you are"
  end

  test "the broadcast carries the time and which map you are on, and nothing else" do
    subscribe_to_world
    perform :push, "x" => 1, "z" => 2, "map" => "caves", "yaw" => 180

    here = @world.reload.here
    assert here[:at].is_a?(Integer), "unix milliseconds"
    assert_equal @caves.name, here[:map], "the map's own simple name"
    assert_equal(-180, here[:yaw])
    assert_equal %i[x y z yaw map at details], here.keys, "no outcome, no derived direction"
  end

  # What is worth saying about a player is the sender's business
  test "anything else a push says about you is carried with it" do
    subscribe_to_world

    perform :push, "coords" => "1 2 3", "level" => 29.7, "experience" => 1451

    assert_equal({ "level" => 29.7, "experience" => 1451 }, @world.reload.here[:details])
  end

  test "the next push is the whole story - what it leaves out is gone" do
    subscribe_to_world
    perform :push, "x" => 1, "z" => 2, "level" => 29.7

    perform :push, "x" => 3, "z" => 4

    assert_empty @world.reload.here[:details]
  end

  test "clearing where you are takes the rest of it with you" do
    subscribe_to_world
    perform :push, "x" => 1, "z" => 2, "level" => 29.7

    # Reloaded first: the push was taken by a record of its own, and this one
    # has not heard about it
    @world.reload.update!(here: {})

    assert_empty @world.reload.here_details
  end
end
