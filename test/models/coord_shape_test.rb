# == Schema Information
#
# Table name: coord_shapes
#
#  id           :bigint           not null, primary key
#  center_x     :float
#  center_y     :float
#  center_z     :float
#  closed       :boolean          default(TRUE), not null
#  color        :text
#  definition   :text
#  extend_end   :boolean          default(FALSE), not null
#  extend_start :boolean          default(FALSE), not null
#  geometry     :jsonb
#  kind         :integer          default("polygon"), not null
#  name         :text
#  notes        :text
#  opacity      :integer          default(20), not null
#  radius       :float
#  show_coords  :boolean          default(FALSE), not null
#  created_at   :datetime         not null
#  updated_at   :datetime         not null
#  coord_map_id :bigint
#
# Indexes
#
#  index_coord_shapes_on_coord_map_id  (coord_map_id)
#
# Foreign Keys
#
#  fk_rails_...  (coord_map_id => coord_maps.id)
#
require "test_helper"

class CoordShapeTest < ActiveSupport::TestCase
  setup { @map = CoordMap.create!(name: "Shapes", axes: "xyz") }

  test "a polygon is parsed into points, two or three numbers a line" do
    shape = build(kind: :polygon, definition: "0, 0\n500 70 0\n500,500")

    assert shape.valid?, shape.errors.full_messages.inspect
    assert_equal [[0, nil, 0], [500, 70, 0], [500, nil, 500]], shape.geometry["points"]
  end

  test "a flat x/y map reads a pair as x and y" do
    flat = CoordMap.create!(name: "Flat", axes: "xy")
    shape = flat.coord_shapes.new(kind: :polygon, color: "#fff", definition: "1,2\n3,4\n5,6")

    assert shape.valid?
    assert_equal [[1, 2, nil], [3, 4, nil], [5, 6, nil]], shape.geometry["points"]
  end

  test "a closed polygon needs three points, an open path only two" do
    assert_not build(kind: :polygon, definition: "0,0\n1,1").valid?
    assert build(kind: :polygon, closed: false, definition: "0,0\n1,1").valid?
    assert_not build(kind: :polygon, closed: false, definition: "0,0").valid?
  end

  test "coordinates can be separated however the game writes them" do
    shape = build(kind: :polygon, definition: "1245 70 -3278\n1173, -3385\n-1510.0 / 70.0 / -7777.0")

    assert shape.valid?, shape.errors.full_messages.inspect
    assert_equal [[1245, 70, -3278], [1173, nil, -3385], [-1510, 70, -7777]], shape.geometry["points"]
  end

  test "a vector is a start point and a bearing, running forever by default" do
    shape = build(kind: :vector, definition: "410 74 -2558 -> -90")

    assert shape.valid?, shape.errors.full_messages.inspect
    assert shape.vector_geometry?
    assert_equal [410, 74, -2558], shape.geometry["start"]
    assert_equal(-90, shape.geometry["bearing"])
    assert_nil shape.geometry["length"], "no length means it does not stop"
  end

  test "a bearing follows the game: zero south, ninety west, half a turn north" do
    headings = {
      0 => [0, 0, 1],      # south is +z
      90 => [-1, 0, 0],    # west is -x
      180 => [0, 0, -1],   # north is -z
      -90 => [1, 0, 0],    # east is +x
    }

    headings.each do |bearing, direction|
      shape = build(kind: :vector, definition: "0 70 0 -> #{bearing}")

      assert shape.valid?, "#{bearing}: #{shape.errors.full_messages.inspect}"
      shape.geometry["direction"].zip(direction).each do |actual, expected|
        assert_in_delta expected, actual, 0.0001, "#{bearing} should face #{direction.inspect}"
      end
    end
  end

  test "a bearing past half a turn is written the way the game writes it" do
    assert_equal(-90, build(kind: :vector, definition: "0 70 0 -> 270").tap(&:valid?).geometry["bearing"])
    assert_equal 45, build(kind: :vector, definition: "0 70 0 -> 405").tap(&:valid?).geometry["bearing"]
  end

  test "any of the usual arrows will do, typed or pasted" do
    ["->", "=>", "-->", "→", "↦", "⇒", "⇢",
     "➔", "➜", "➞", "⟶", "⟹", "⟼"].each do |arrow|
      shape = build(kind: :vector, definition: "410 74 -2558 #{arrow} -90 500")

      assert shape.valid?, "#{arrow}: #{shape.errors.full_messages.inspect}"
      assert_equal(-90, shape.geometry["bearing"], arrow)
      assert_equal 500, shape.geometry["length"], arrow
    end
  end

  test "a greater-than bound is still a bound and not an arrow" do
    shape = build(kind: :vector, definition: "x = 1200\nz >= -3000")

    assert shape.valid?, shape.errors.full_messages.inspect
    assert shape.formula?, "the > in a bound must not be read as an arrow"
  end

  test "a second number is how far the vector runs" do
    shape = build(kind: :vector, definition: "410 74 -2558 -> -90 500")

    assert shape.valid?, shape.errors.full_messages.inspect
    assert_equal 500, shape.geometry["length"]
    assert_in_delta 1, shape.geometry["direction"][0], 0.0001, "the direction stays a unit heading"
  end

  test "a vector needs a bearing it can read, and only one line" do
    ["0 70 0 ->", "0 70 0 -> 1 2 3", "0 70 0 -> east"].each do |definition|
      shape = build(kind: :vector, definition:)

      assert_not shape.valid?, definition
      assert_match(/bearing in degrees/, shape.errors.full_messages.join, definition)
    end

    short = build(kind: :vector, definition: "0 70 0 -> 90 0")
    assert_not short.valid?
    assert_match(/more than zero/, short.errors.full_messages.join)

    crowded = build(kind: :vector, definition: "0 70 0 -> 90\n0 70 0 -> 180")
    assert_not crowded.valid?
    assert_match(/single line/, crowded.errors.full_messages.join)
  end

  test "a bearing needs a map with a z axis to mean anything" do
    flat = CoordMap.create!(name: "Flat Bearing", axes: "xy")
    shape = flat.coord_shapes.new(kind: :vector, color: "#fff", definition: "10 20 -> 45")

    assert_not shape.valid?
    assert_match(/needs a map that uses Z/, shape.errors.full_messages.join)
  end

  test "a vector can be written as a formula instead" do
    assert build(kind: :vector, definition: "x = 1200").valid?
    assert_not build(kind: :vector, definition: "0 70 0").valid?
  end

  test "a circle is normalised the same way, and needs a radius" do
    shape = build(kind: :circle, center_x: 100, center_y: 64, center_z: -200, radius: 800)

    assert shape.valid?
    assert_equal({ "type" => "circle", "center" => [100, 64, -200], "radius" => 800 }, shape.geometry)
    assert_not build(kind: :circle, center_x: 1, radius: 0).valid?
  end

  test "a line can be written as a formula instead of points" do
    shape = build(kind: :vector, definition: "x = 1200\nz > -3000\nz <= 500")

    assert shape.valid?, shape.errors.full_messages.inspect
    assert shape.formula?
    assert_equal({ "axis" => "x", "from" => nil, "coef" => 0.0, "offset" => 1200.0 },
                 shape.geometry["relation"])
    assert_equal [{ "axis" => "z", "op" => ">", "value" => -3000.0 },
                  { "axis" => "z", "op" => "<=", "value" => 500.0 }], shape.geometry["bounds"]
  end

  test "a sloped formula keeps its coefficient and offset" do
    cases = {
      "z = 2x + 500" => [2.0, 500.0],
      "z = x" => [1.0, 0.0],
      "z = -x - 100" => [-1.0, -100.0],
      "z = 0.5x + 10" => [0.5, 10.0],
    }

    cases.each do |definition, (coef, offset)|
      shape = build(kind: :vector, definition: definition)
      assert shape.valid?, "#{definition}: #{shape.errors.full_messages.inspect}"
      relation = shape.geometry["relation"]

      assert_equal "z", relation["axis"], definition
      assert_equal "x", relation["from"], definition
      assert_in_delta coef, relation["coef"], 0.0001, definition
      assert_in_delta offset, relation["offset"], 0.0001, definition
    end
  end

  test "a formula that says nothing about where the line is complains" do
    shape = build(kind: :vector, definition: "z > -3000")

    assert_not shape.valid?
    assert_match(/where the line is/, shape.errors.full_messages.join)
  end

  test "two lines cannot both define the line" do
    shape = build(kind: :vector, definition: "x = 1200\nz = 500")

    assert_not shape.valid?
    assert_match(/only one line/, shape.errors.full_messages.join)
  end

  test "gibberish is reported rather than silently dropped" do
    shape = build(kind: :polygon, definition: "0,0\nwhat\n1,1\n2,2")

    assert_not shape.valid?
    assert_match(/needs two or three numbers/, shape.errors.full_messages.join)
  end

  test "a shape can carry notes" do
    shape = build(kind: :polygon, name: "Zone", notes: "cleared for building", definition: "0,0\n1,0\n1,1")

    assert shape.valid?, shape.errors.full_messages.inspect
    shape.save!
    assert_equal "cleared for building", shape.reload.notes
  end

  test "points can be handed over as numbers instead of typed out" do
    shape = build(kind: :polygon, points: [[0, 0], [500, 70, 0], [500, 500]])

    assert shape.valid?, shape.errors.full_messages.inspect
    assert_equal [[0, nil, 0], [500, 70, 0], [500, nil, 500]], shape.geometry["points"]
  end

  test "a point already written as a line is left as it is" do
    shape = build(kind: :polygon, points: ["1245 70 -3278", [1173, -3385], [-1510, -7777]])

    assert shape.valid?, shape.errors.full_messages.inspect
    assert_equal [1245, 70, -3278], shape.points.first
  end

  test "a missing height leaves a pair, which the map reads by its own axes" do
    shape = build(kind: :polygon, points: [[0, nil, 0], [1, nil, 1], [2, nil, 2]])

    assert_equal "0 0\n1 1\n2 2", shape.definition
    assert shape.valid?, shape.errors.full_messages.inspect
    assert_equal [[0, nil, 0], [1, nil, 1], [2, nil, 2]], shape.points
  end

  private

  def build(attrs)
    @map.coord_shapes.new({ color: "#4488ff" }.merge(attrs))
  end
end
