require "test_helper"

class HereApiTest < ActionDispatch::IntegrationTest
  include ActionCable::TestHelper

  setup do
    @world = World.create!(name: "Here World")
    @surface = @world.coord_maps.create!(name: "Surface", axes: "xyz")
    @caves = @world.coord_maps.create!(name: "Caves", axes: "xyz")
  end

  test "a position can be posted at the world as a pasted coordinate and a facing" do
    put coord_map_here_path(@world.friendly_url), params: { coords: "410 74 -2558", yaw: -90, map: "caves" }, as: :json

    assert_response :success
    assert_equal [410, 74, -2558], body["here"].values_at("x", "y", "z").map(&:to_i)
    assert_equal(-90, body["here"]["yaw"])
    assert_equal @caves.name, body["here"]["map"], "and which map you are on"
    assert body["here"]["at"].is_a?(Integer), "unix milliseconds"
  end

  test "the axes can be sent separately, and posting works as well as putting" do
    post coord_map_here_path(@world.friendly_url), params: { x: 1, y: 2, z: 3, yaw: 0 }, as: :json

    assert_response :success
    assert_equal [1, 2, 3], @world.reload.slice(:here_x, :here_y, :here_z).values.map(&:to_i)
  end

  test "posting through one of the world's maps says you are on that map" do
    put coord_map_here_path(@caves), params: { coords: "5 6 7" }, as: :json

    assert_response :success
    assert_equal @caves.id, @world.reload.here_map_id
  end

  test "a facing past half a turn is written the way the game writes it" do
    put coord_map_here_path(@world.friendly_url), params: { coords: "0 0 0", yaw: 270 }, as: :json

    assert_equal(-90, @world.reload.here_yaw)
  end

  test "a position with no facing is fine, there is just nothing to point" do
    put coord_map_here_path(@world.friendly_url), params: { coords: "5 6 7" }, as: :json

    assert_response :success
    assert_nil body["here"]["yaw"]
  end

  # On its own channel, so streaming a position does not re-send every point
  # and shape to everyone watching
  test "moving reaches everyone on the world's position stream" do
    assert_broadcasts "here_#{@world.friendly_url}", 1 do
      put coord_map_here_path(@world.friendly_url), params: { coords: "1 2 3" }, as: :json
    end

    assert_no_broadcasts MapChannel.broadcasting_for("map_#{@surface.friendly_url}") do
      put coord_map_here_path(@world.friendly_url), params: { coords: "4 5 6" }, as: :json
    end
  end

  test "whatever else a push says about you comes back with it" do
    put coord_map_here_path(@world.friendly_url), params: {
      coords: "410 74 -2558", yaw: -90, level: 29.7, experience: 1451,
    }, as: :json

    assert_response :success
    assert_equal({ "level" => 29.7, "experience" => 1451 }, body["here"]["details"])
  end

  test "the position itself is never left lying in the metadata" do
    put coord_map_here_path(@caves), params: { coords: "1 2 3", yaw: 45, at: 1788904113855 }, as: :json

    assert_response :success
    assert_empty body["here"]["details"]
  end

  test "a map that is not in this world is refused with a reason" do
    elsewhere = CoordMap.create!(name: "Far Off")

    put coord_map_here_path(@world.friendly_url), params: { coords: "1 2 3", map: elsewhere.friendly_url }, as: :json

    assert_response :unprocessable_entity
    assert_includes body["errors"].join, "not a map in Here World"
    assert_nil @world.reload.here
  end

  test "a message from before the one already held is dropped" do
    put coord_map_here_path(@world.friendly_url), params: { coords: "5 5 5" }, as: :json

    put coord_map_here_path(@world.friendly_url),
        params: { coords: "9 9 9", at: (1.hour.ago.to_f * 1000).round }, as: :json

    assert_equal 5.0, @world.reload.here_x, "an older stamp changes nothing"
    assert_equal 5.0, body["here"]["x"], "and it answers with where you actually are"
  end

  test "a position is needed" do
    put coord_map_here_path(@world.friendly_url), params: { yaw: 90 }, as: :json

    assert_response :unprocessable_entity
    assert_includes body["errors"].join, "needs a position"
    assert_nil @world.reload.here
  end

  test "it can be cleared, and comes back with the rest of the map" do
    put coord_map_here_path(@world.friendly_url), params: { coords: "1 2 3", yaw: 45, map: "surface" }, as: :json

    get state_coord_map_path(@surface)
    assert_equal 45, body["map"]["here"]["yaw"]
    assert_equal "Here World", body["map"]["world"]["name"]

    delete coord_map_here_path(@world.friendly_url)
    assert_response :success
    assert_nil body["here"]
    assert_nil @world.reload.here

    get state_coord_map_path(@surface)
    assert_nil body["map"]["here"]
  end

  test "a world that is not there is a json 404" do
    put coord_map_here_path("no-such-world"), params: { coords: "1 2 3" }, as: :json

    assert_response :not_found
    assert body["errors"].any?
  end

  test "a point can be pushed at the world, naming which map" do
    post coord_map_coord_points_path(@world.friendly_url),
         params: { coords: "1 2 3", name: "Deep Thing", map: "caves" }, as: :json

    assert_response :success
    assert_equal @caves.id, @caves.coord_points.find_by(name: "Deep Thing").coord_map_id
  end

  test "a point pushed with no map named goes to the world's first" do
    post coord_map_coord_points_path(@world.friendly_url), params: { coords: "9 9 9", name: "Up Top" }, as: :json

    assert_response :success
    assert_equal @surface.id, CoordPoint.find_by(name: "Up Top").coord_map_id
  end

  test "a point pushed at a map that is not in the world is a 404" do
    post coord_map_coord_points_path(@world.friendly_url), params: { coords: "1 2 3", map: "nowhere" }, as: :json

    assert_response :not_found
  end

  private

  def body
    JSON.parse(response.body)
  end
end
