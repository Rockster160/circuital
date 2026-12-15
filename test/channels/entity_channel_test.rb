require "test_helper"

class EntityChannelTest < ActionCable::Channel::TestCase
  setup do
    @world = World.create!(name: "Streamed Mobs")
    @surface = @world.coord_maps.create!(name: "Surface", axes: "xyz")
    @caves = @world.coord_maps.create!(name: "Caves", axes: "xyz")
    stub_connection
  end

  def stream_name
    "entities_#{@world.friendly_url}"
  end

  def subscribe_to_world
    subscribe(world: @world.friendly_url)
  end

  def last_broadcast
    JSON.parse(broadcasts(stream_name).last)
  end

  # Nothing is kept, so a fresh connection has nothing to be caught up on -
  # the next list along is never more than a tick away
  test "subscribing says nothing has been heard, and how long one lasts" do
    subscribe_to_world

    assert subscription.confirmed?
    assert_has_stream stream_name
    assert_equal [], transmissions.last["entities"]
    assert_nil transmissions.last["at"]
    assert_equal 30_000, transmissions.last["stale_after"]
  end

  test "an alert goes out to the game and every page once, and a watch at most once a minute" do
    EntityChannel::ALERTED.clear
    subscribe_to_world
    here = "here_#{@world.friendly_url}"
    alert = {
      "watch"  => "piglin brute",
      "uuid"   => "bbb",
      "title"  => "piglin_brute",
      "detail" => "-120 45 310 · 34 blocks away",
    }

    assert_broadcasts(here, 1) do
      perform :alert, alert
      perform :alert, alert
    end
    assert_equal alert, JSON.parse(broadcasts(here).last)["alert"]

    # Another one for the same watch waits out the minute; another watch does not
    assert_no_broadcasts(here) { perform :alert, alert.merge("uuid" => "ccc") }
    assert_broadcasts(here, 1) { perform :alert, alert.merge("watch" => "brute") }

    # A minute on, one already said is still not news, and a new one is
    travel 61.seconds do
      assert_no_broadcasts(here) { perform :alert, alert }
      assert_broadcasts(here, 1) { perform :alert, alert.merge("uuid" => "ccc") }
    end

    # Nothing to say what turned up is nothing to pass on
    travel 3.minutes do
      assert_no_broadcasts(here) { perform :alert, alert.except("title").merge("uuid" => "ddd") }
      assert_no_broadcasts(stream_name) { perform :alert, alert.merge("uuid" => "eee") }
    end
  end

  test "a pushed list goes straight back out to everyone watching" do
    subscribe_to_world

    assert_broadcasts(stream_name, 1) do
      perform :push, "entities" => [
        { "uuid" => "aaa", "name" => "Steve", "type" => "player", "coords" => "10 64 -20" },
      ], "map" => "caves"
    end

    entity = last_broadcast["entities"].first
    assert_equal "Steve", entity["name"]
    assert_equal "Caves", entity["map"]
    assert_equal 10.0, entity["x"]
  end

  test "each list is the whole list - what is not in it is not sent on" do
    subscribe_to_world
    perform :push, "entities" => [{ "uuid" => "aaa", "x" => 1 }, { "uuid" => "bbb", "x" => 2 }]

    perform :push, "entities" => [{ "uuid" => "bbb", "x" => 9 }]

    assert_equal ["bbb"], last_broadcast["entities"].map { |entity| entity["uuid"] }
  end

  test "an empty list is how you say everything has gone" do
    subscribe_to_world

    perform :push, "entities" => []

    assert_equal [], last_broadcast["entities"]
    assert last_broadcast["at"], "and it is still a list, so it is not stale"
  end

  test "a push with no list at all is refused, and the sender told why" do
    subscribe_to_world

    perform :push, "map" => "caves"

    assert_match(/needs an `entities` list/, transmissions.last["error"])
  end

  test "an entity with no uuid is refused, and the sender told why" do
    subscribe_to_world

    perform :push, "entities" => [{ "name" => "Anonymous", "x" => 1 }]

    assert_match(/needs a uuid/, transmissions.last["error"])
  end

  test "a map this world does not have is refused, and the sender told why" do
    subscribe_to_world

    perform :push, "entities" => [{ "uuid" => "aaa", "x" => 1 }], "map" => "atlantis"

    assert_match(/atlantis is not a map in Streamed Mobs/, transmissions.last["error"])
  end

  # A push nobody could read is no reason to clear everyone else's screen
  test "a push that was not understood reaches nobody but whoever sent it" do
    subscribe_to_world
    perform :push, "entities" => [{ "uuid" => "aaa", "x" => 1 }]

    assert_no_broadcasts(stream_name) do
      perform :push, "entities" => [{ "name" => "Anonymous" }]
    end
  end

  # Nothing is stored, so ordering is settled by whoever is looking at it -
  # the stamp rides along for them to sort by
  test "the sender's stamp is carried through untouched" do
    subscribe_to_world
    stamp = ((Time.current - 3.seconds).to_f * 1000).round

    perform :push, "entities" => [{ "uuid" => "aaa", "x" => 1 }], "at" => stamp

    assert_equal stamp, last_broadcast["at"]
  end

  # A list several times a second would be unbearable if it dragged every
  # point and shape along with it
  test "streaming entities does not touch the map's own stream" do
    subscribe_to_world

    assert_no_broadcasts MapChannel.broadcasting_for("map_#{@surface.friendly_url}") do
      perform :push, "entities" => [{ "uuid" => "aaa", "x" => 1 }]
    end
  end
end
