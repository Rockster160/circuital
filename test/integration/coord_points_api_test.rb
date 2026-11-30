require "test_helper"

class CoordPointsApiTest < ActionDispatch::IntegrationTest
  include ActionCable::TestHelper

  setup do
    @map = CoordMap.create!(name: "Api World", axes: "xyz")
    @home = @map.coord_points.create!(x: 100, y: 70, z: -200, name: "Home", color: "#ff0000", shape: :circle)
  end

  test "a point can be created from a single pasted coordinate" do
    post coord_map_coord_points_path(@map), params: { coords: "410 74 -2558", name: "Emberfall" }, as: :json

    assert_response :success
    point = @map.coord_points.find_by(name: "Emberfall")
    assert_equal [410, 74, -2558], [point.x, point.y, point.z].map(&:to_i)

    # Enough is filled in that nothing else has to be sent
    assert_equal CoordPoint::DEFAULT_COLOR, point.color
    assert_equal "circle", point.shape

    # ...and the whole point comes back, not just its id
    assert_equal point.id, body["id"]
    assert_equal 410.0, body["x"]
    assert_equal [], body["line_to_ids"]
  end

  test "coordinates can be sent as separate fields instead" do
    post coord_map_coord_points_path(@map),
         params: { x: 1, y: 2, z: 3, name: "Split", color: "#00ff00", shape: "star" },
         as: :json

    assert_response :success
    point = @map.coord_points.find_by(name: "Split")
    assert_equal [1, 2, 3], [point.x, point.y, point.z].map(&:to_i)
    assert_equal "star", point.shape
  end

  test "separators in a pasted coordinate do not matter" do
    ["410, 74, -2558", "410 74 -2558", "410.0 / 74.0 / -2558.0"].each_with_index do |coords, index|
      post coord_map_coord_points_path(@map), params: { coords:, name: "Paste #{index}" }, as: :json

      assert_response :success, coords
      assert_equal [410, 74, -2558], body.values_at("x", "y", "z").map(&:to_i), coords
    end
  end

  test "a point dropped on exactly the spot of another becomes part of it" do
    @mine = @map.coord_points.create!(x: 0, y: 12, z: 0, name: "Mine")
    @home.update!(tags: ["base"], notes: "chests")
    post coord_map_coord_points_path(@map),
         params: {
           coords:          "100 70 -200",
           name:            "Home Portal",
           tags:            ["portal"],
           notes:           "lit",
           color:           "#cccccc",
           connect_from_id: @mine.id,
         },
         as: :json

    assert_response :success
    assert_equal @home.id, body["id"]
    assert_equal 2, @map.coord_points.count
    @home.reload
    assert_equal "Home Portal", @home.name, "a name it brings wins"
    assert_equal "#ff0000", @home.color, "a colour every pin sends does not"
    assert_equal ["base", "portal"], @home.tags
    assert_equal "chests\n\nlit", @home.notes
    assert_equal [@mine.id], @home.line_from_ids

    # Unnamed and joined from itself, as /path at the same spot twice sends it
    post coord_map_coord_points_path(@map),
         params: { coords: "100 70 -200", name: "", connect_from_id: @home.id },
         as: :json

    assert_equal @home.id, body["id"]
    assert_equal "Home Portal", @home.reload.name, "a blank name keeps the one there"
    assert_equal [@mine.id], @home.line_from_ids, "no line from a point to itself"
    assert_equal 2, @map.coord_points.count
  end

  test "a point a block away, or asked to stay apart, is a point of its own" do
    post coord_map_coord_points_path(@map), params: { coords: "100 71 -200", name: "Above" }, as: :json
    assert_not_equal @home.id, body["id"]

    post coord_map_coord_points_path(@map),
         params: { coords: "100 70 -200", name: "Grave", merge: false },
         as: :json
    assert_not_equal @home.id, body["id"]
    assert_equal "Home", @home.reload.name

    assert_equal 3, @map.coord_points.count
  end

  test "notes can be left on a point and read back" do
    post coord_map_coord_points_path(@map),
         params: { coords: "1 2 3", name: "Portal", notes: "linked to the hub\nneeds obsidian" },
         as: :json

    assert_response :success
    assert_equal "linked to the hub\nneeds obsidian", body["notes"]

    point = @map.coord_points.find_by(name: "Portal")
    get coord_map_coord_point_path(@map, point)
    assert_equal "linked to the hub\nneeds obsidian", body["notes"]

    patch coord_map_coord_point_path(@map, point), params: { notes: "rebuilt" }, as: :json
    assert_equal "rebuilt", point.reload.notes
    assert_equal "Portal", point.name, "changing the notes leaves everything else alone"
  end

  test "tags can be a list or a comma separated string" do
    post coord_map_coord_points_path(@map),
         params: { coords: "1 2 3", name: "Listed", tags: ["Base", "portal"] }, as: :json
    assert_response :success
    assert_equal ["base", "portal"], @map.coord_points.find_by(name: "Listed").tags

    post coord_map_coord_points_path(@map),
         params: { coords: "4 5 6", name: "Joined", tags: "Base, portal" }, as: :json
    assert_response :success
    assert_equal ["base", "portal"], @map.coord_points.find_by(name: "Joined").tags
  end

  test "a point created over the API reaches anyone watching the map" do
    assert_broadcasts MapChannel.broadcasting_for("map_#{@map.friendly_url}"), 1 do
      post coord_map_coord_points_path(@map), params: { coords: "9 9 9" }, as: :json
    end
  end

  test "what is wrong comes back as json, not an error page" do
    post coord_map_coord_points_path(@map), params: { name: "Nowhere" }, as: :json

    assert_response :unprocessable_entity
    assert_includes body["errors"], "X can't be blank"
    assert_equal 1, @map.coord_points.count
  end

  test "an unreadable coordinate says so" do
    post coord_map_coord_points_path(@map), params: { coords: "somewhere over there" }, as: :json

    assert_response :unprocessable_entity
    assert(body["errors"].any? { |message| message.include?("two or three numbers") }, body["errors"].inspect)
  end

  test "a map or point that does not exist is a json 404" do
    post coord_map_coord_points_path("no-such-map"), params: { coords: "1 2 3" }, as: :json
    assert_response :not_found
    assert body["errors"].any?

    get coord_map_coord_point_path(@map, 0)
    assert_response :not_found
  end

  test "points can be listed, read back, changed and removed" do
    other = @map.coord_points.create!(x: 5, y: 6, z: 7, name: "Other", color: "#fff", shape: :square)
    @home.lines_from.create!(line_to: other)

    get coord_map_coord_points_path(@map)
    assert_response :success
    assert_equal ["Home", "Other"], body["points"].map { |point| point["name"] }.sort

    get coord_map_coord_point_path(@map, @home)
    assert_response :success
    assert_equal [other.id], body["line_to_ids"]

    patch coord_map_coord_point_path(@map, @home), params: { coords: "1 2 3", name: "Moved" }, as: :json
    assert_response :success
    assert_equal [1, 2, 3], @home.reload.slice(:x, :y, :z).values.map(&:to_i)
    assert_equal "Moved", @home.name

    delete coord_map_coord_point_path(@map, @home)
    assert_response :success
    assert_not CoordPoint.exists?(@home.id)
  end

  test "a flat map reads a pair as x and y" do
    flat = CoordMap.create!(name: "Api Flat", axes: "xy")

    post coord_map_coord_points_path(flat), params: { coords: "10 20", name: "Flat" }, as: :json

    assert_response :success
    point = flat.coord_points.sole
    assert_equal [10, 20], [point.x, point.y].map(&:to_i)
    assert_nil point.z
  end

  test "a world's address changes a point on any of its maps, and adds one to the map named" do
    world = @map.world
    nether = world.coord_maps.create!(name: "Nether", scale: 8)
    portal = nether.coord_points.create!(x: 10, y: 70, z: 20, name: "Portal")

    assert_broadcasts MapChannel.broadcasting_for("map_#{nether.friendly_url}"), 1 do
      patch coord_map_coord_point_path(world, portal), params: { x: 12, name: "Hub" }, as: :json
    end
    assert_equal [12.0, "Hub"], [portal.reload.x, portal.name]

    post coord_map_coord_points_path(world),
         params: { coords: "40 70 20", name: "Fortress", map: nether.friendly_url,
                   connect_from_id: portal.id },
         as: :json

    fortress = nether.coord_points.find_by!(name: "Fortress")
    assert_equal [fortress.id], portal.reload.line_to_ids
    assert_nil @map.coord_points.find_by(name: "Fortress")
  end

  private

  def body
    JSON.parse(response.body)
  end
end
