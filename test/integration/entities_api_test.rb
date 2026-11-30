require "test_helper"

class EntitiesApiTest < ActionDispatch::IntegrationTest
  include ActionCable::TestHelper

  setup do
    @world = World.create!(name: "Entity World")
    @surface = @world.coord_maps.create!(name: "Surface", axes: "xyz")
    @caves = @world.coord_maps.create!(name: "Caves", axes: "xyz")
  end

  def stream_name
    "entities_#{@world.friendly_url}"
  end

  test "a list can be posted at the world" do
    put coord_map_entities_path(@world.friendly_url), params: {
      entities: [
        { uuid: "aaa", name: "Steve", type: "player", coords: "10 64 -20", yaw: -90, color: "#ff8800" },
        { uuid: "bbb", type: "villager", job: "Librarian", x: 4, y: 65, z: 9 },
      ],
      map: "caves",
    }, as: :json

    assert_response :success
    assert_equal ["Steve", nil], body["entities"].map { |entity| entity["name"] }
    assert_equal "Librarian", body["entities"].last["job"]
    assert_equal "Caves", body["entities"].first["map"]
    assert_equal "#ff8800", body["entities"].first["color"]
    assert_equal 30_000, body["stale_after"]
  end

  test "posting through one of the world's maps puts them on that map" do
    post coord_map_entities_path(@caves), params: { entities: [{ uuid: "aaa", x: 1, z: 2 }] }, as: :json

    assert_response :success
    assert_equal "Caves", body["entities"].first["map"]
  end

  test "the next list is the whole list - anything left out has gone" do
    put coord_map_entities_path(@world.friendly_url),
        params: { entities: [{ uuid: "aaa", x: 1 }, { uuid: "bbb", x: 2 }] }, as: :json

    put coord_map_entities_path(@world.friendly_url),
        params: { entities: [{ uuid: "bbb", x: 9 }] }, as: :json

    assert_equal ["bbb"], body["entities"].map { |entity| entity["uuid"] }
  end

  test "an empty list clears them, and is still a list" do
    put coord_map_entities_path(@world.friendly_url), params: { entities: [] }, as: :json

    assert_response :success
    assert_equal [], body["entities"]
    assert body["at"], "something was heard from, it just saw nothing"
  end

  test "clearing them says nothing has been heard at all" do
    delete coord_map_entities_path(@world.friendly_url)

    assert_response :success
    assert_nil body["at"]
    assert_equal [], body["entities"]
  end

  test "whatever else a sender includes comes back with it" do
    put coord_map_entities_path(@world.friendly_url), params: {
      entities: [{ uuid: "aaa", name: "Zed", type: "zombie", x: 1, z: 2,
                   health: 18.5, level: 3, baby: false }],
    }, as: :json

    assert_response :success
    assert_equal({ "health" => 18.5, "level" => 3, "baby" => false }, body["entities"].first["details"])
  end

  test "an extra key is only ever something to show" do
    put coord_map_entities_path(@world.friendly_url),
        params: { entities: [{ uuid: "aaa", x: 1, world_id: 9999, id: 42 }] }, as: :json

    assert_response :success
    entity = body["entities"].first
    assert_equal({ "world_id" => 9999, "id" => 42 }, entity["details"], "shown, and nothing more")
    assert_equal %w[uuid kind name type job color x y z yaw map details], entity.keys
  end

  test "an entity is a mob unless it says it is a dropped item or something else" do
    put coord_map_entities_path(@world.friendly_url), params: {
      entities: [
        { uuid: "aaa", x: 1 },
        { uuid: "bbb", x: 2, kind: "item", count: 3 },
        { uuid: "ccc", x: 3, kind: "other" },
        { uuid: "ddd", x: 4, kind: "dragon" },
      ],
    }, as: :json

    assert_equal %w[mob item other mob], body["entities"].map { |entity| entity["kind"] }
    assert_equal({ "count" => 3 }, body["entities"].second["details"])
  end

  test "no list at all is refused with a reason" do
    put coord_map_entities_path(@world.friendly_url), params: { map: "caves" }, as: :json

    assert_response :unprocessable_entity
    assert_includes body["errors"].join, "needs an `entities` list"
  end

  test "an entity with no uuid is refused with a reason" do
    put coord_map_entities_path(@world.friendly_url),
        params: { entities: [{ name: "Anonymous", x: 1 }] }, as: :json

    assert_response :unprocessable_entity
    assert_includes body["errors"].join, "needs a uuid"
  end

  test "a map that is not in this world is refused with a reason" do
    put coord_map_entities_path(@world.friendly_url),
        params: { entities: [{ uuid: "aaa", x: 1 }], map: "atlantis" }, as: :json

    assert_response :unprocessable_entity
    assert_includes body["errors"].join, "atlantis is not a map in Entity World"
  end

  # On its own channel, so a list several times a second does not re-send
  # every point and shape to everyone watching
  test "a list reaches everyone on the world's entity stream, and nobody else" do
    assert_broadcasts stream_name, 1 do
      put coord_map_entities_path(@world.friendly_url), params: { entities: [{ uuid: "aaa", x: 1 }] }, as: :json
    end

    assert_no_broadcasts MapChannel.broadcasting_for("map_#{@surface.friendly_url}") do
      put coord_map_entities_path(@world.friendly_url), params: { entities: [{ uuid: "aaa", x: 2 }] }, as: :json
    end

    assert_broadcasts stream_name, 1 do
      delete coord_map_entities_path(@world.friendly_url)
    end
  end

  test "a push that was not understood reaches nobody" do
    assert_no_broadcasts stream_name do
      put coord_map_entities_path(@world.friendly_url), params: { entities: [{ x: 1 }] }, as: :json
    end
  end

  test "a world that is not there is a json 404" do
    put coord_map_entities_path("no-such-world"), params: { entities: [] }, as: :json

    assert_response :not_found
    assert body["errors"].any?
  end

  def body
    JSON.parse(response.body)
  end
end
