require "test_helper"

class EntityStreamTest < ActiveSupport::TestCase
  setup do
    @world = World.create!(name: "Populated")
    @surface = @world.coord_maps.create!(name: "Surface", axes: "xyz")
    @caves = @world.coord_maps.create!(name: "Caves", axes: "xyz", scale: 8)
  end

  def read(list, **opts)
    EntityStream.new(@world, { "entities" => list }.merge(opts.stringify_keys))
  end

  def entities(list, **opts)
    read(list, **opts).payload[:entities]
  end

  test "a list is read whole and passed straight on" do
    list = entities([
      { "uuid" => "aaa", "name" => "Steve", "type" => "player", "coords" => "10 64 -20", "yaw" => 270 },
      { "uuid" => "bbb", "type" => "villager", "job" => "Librarian", "x" => 4, "y" => 65, "z" => 9 },
    ])

    steve, cleric = list
    assert_equal [10, 64, -20], steve.values_at(:x, :y, :z).map(&:to_i)
    assert_equal(-90, steve[:yaw], "written the way the game writes a bearing")
    assert_equal "player", steve[:type]
    assert_equal "Librarian", cleric[:job]
  end

  # The whole point of it: a list replaced several times a second is not worth
  # reading and writing back out of a table
  test "nothing is written down" do
    written = []
    sub = ActiveSupport::Notifications.subscribe("sql.active_record") do |_, _, _, _, data|
      written << data[:sql] if data[:sql].to_s.match?(/\A(INSERT|UPDATE|DELETE)/i)
    end

    entities(50.times.map { |n| { "uuid" => "mob-#{n}", "x" => n, "map" => "caves" } })
    ActiveSupport::Notifications.unsubscribe(sub)

    assert_empty written, "a list is read and passed on, never stored"
    assert_not ActiveRecord::Base.connection.table_exists?(:entities), "there is no table to store it in"
  end

  test "a whole list costs a handful of queries, not one per entity" do
    counted = 0
    sub = ActiveSupport::Notifications.subscribe("sql.active_record") do |_, _, _, _, data|
      counted += 1 unless data[:name] == "SCHEMA" || data[:cached]
    end

    entities(400.times.map { |n| { "uuid" => "mob-#{n}", "x" => n, "map" => n.even? ? "caves" : "surface" } })
    ActiveSupport::Notifications.unsubscribe(sub)

    assert_operator counted, :<=, 10, "each map name is looked up once, however many entities say it"
  end

  # A nameless mob has nothing to be called without it
  test "the kind of thing it is is taken under any of the names for it" do
    list = entities([
      { "uuid" => "aaa", "x" => 1, "type" => "villager" },
      { "uuid" => "bbb", "x" => 2, "entity_type" => "creeper" },
      { "uuid" => "ccc", "x" => 3, "entityType" => "zombie" },
    ])

    assert_equal %w[villager creeper zombie], list.map { |entity| entity[:type] }
    assert list.all? { |entity| entity[:details].empty? }, "and not left lying in the extras"
  end

  test "anything else a sender includes is kept as it came" do
    details = entities([{
      "uuid" => "aaa", "name" => "Zed", "type" => "zombie", "x" => 1, "z" => 2,
      "health" => 18.5, "level" => 3, "baby" => false, "holding" => { "item" => "shovel" },
    }]).first[:details]

    assert_equal ["health", "level", "baby", "holding"], details.keys, "in the order they were sent"
    assert_equal 18.5, details["health"]
    assert_equal false, details["baby"], "false is a value, not a missing one"
    assert_equal({ "item" => "shovel" }, details["holding"])
  end

  test "the same entity twice in one list is the last thing said about it" do
    list = entities([
      { "uuid" => "aaa", "name" => "First", "x" => 1 },
      { "uuid" => "aaa", "name" => "Second", "x" => 2 },
    ])

    assert_equal 1, list.length
    assert_equal "Second", list.first[:name]
  end

  test "entities land on the map the list names" do
    assert_equal "Caves", entities([{ "uuid" => "aaa", "x" => 1 }], map: "caves").first[:map]
  end

  test "an entity can name a map of its own, against the rest of the list" do
    list = entities([
      { "uuid" => "aaa", "x" => 1 },
      { "uuid" => "bbb", "x" => 2, "map" => "caves" },
    ], map: "surface")

    assert_equal ["Surface", "Caves"], list.map { |entity| entity[:map] }
  end

  test "with no map named they are taken to be on the same one you are" do
    @world.move_here(x: 1, z: 1, map: "caves")

    assert_equal "Caves", entities([{ "uuid" => "aaa", "x" => 1 }]).first[:map]
  end

  test "a map this world does not have is refused, and named" do
    stream = read([{ "uuid" => "aaa", "x" => 1, "map" => "nowhere" }])

    assert_equal :unknown_map, stream.outcome
    assert_equal "nowhere", stream.unknown
    assert_nil stream.payload
  end

  test "every entity needs a uuid - there is nothing to match it up by otherwise" do
    assert_equal :unnamed, read([{ "name" => "Anonymous", "x" => 1 }]).outcome
  end

  # A list is passed on or it is not: half of one would look like the rest of
  # the world had vanished
  test "one bad entry means none of the list is passed on" do
    assert_nil read([{ "uuid" => "bbb", "x" => 2 }, { "uuid" => "", "x" => 3 }]).payload
  end

  test "no list at all is not an empty list" do
    assert_equal :nothing_sent, read(nil).outcome
    assert_equal :streamed, read([]).outcome
  end

  test "the sender's own stamp is carried, so a browser can order them" do
    at = 1.hour.ago
    payload = read([{ "uuid" => "aaa", "x" => 1 }], at: (at.to_f * 1000).round).payload

    assert_equal (at.to_f * 1000).round, payload[:at]
    assert_equal 30_000, payload[:stale_after]
  end

  test "with no stamp it is stamped on arrival" do
    payload = read([{ "uuid" => "aaa", "x" => 1 }]).payload

    assert_in_delta (Time.current.to_f * 1000).round, payload[:at], 1000
  end

  test "an entity carries only what it is made of, and its extras" do
    entity = entities([{ "uuid" => "aaa", "x" => 1, "color" => "#abcdef" }], map: "caves").first

    assert_equal %i[uuid kind name type job color x y z yaw map details], entity.keys
    assert_equal "#abcdef", entity[:color]
  end

  test "nothing having been said is not the same as nothing being there" do
    assert_equal({ entities: [], at: nil, stale_after: 30_000 }, EntityStream.nothing)
  end
end
