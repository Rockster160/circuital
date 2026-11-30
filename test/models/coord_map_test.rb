# == Schema Information
#
# Table name: coord_maps
#
#  id            :bigint           not null, primary key
#  axes          :text             default("xyz"), not null
#  friendly_url  :text
#  name          :text
#  scale         :float            default(1.0), not null
#  settings      :json             not null
#  created_at    :datetime         not null
#  updated_at    :datetime         not null
#  home_point_id :bigint
#  world_id      :bigint
#
# Indexes
#
#  index_coord_maps_on_friendly_url   (friendly_url) UNIQUE
#  index_coord_maps_on_home_point_id  (home_point_id)
#  index_coord_maps_on_world_id       (world_id)
#
# Foreign Keys
#
#  fk_rails_...  (home_point_id => coord_points.id) ON DELETE => nullify
#  fk_rails_...  (world_id => worlds.id)
#
require "test_helper"

class CoordMapTest < ActiveSupport::TestCase
  test "the vertical axis is z unless the map only uses y" do
    assert_equal "z", CoordMap.new(axes: "xz").vertical_axis
    assert_equal "z", CoordMap.new(axes: "xyz").vertical_axis
    assert_equal "y", CoordMap.new(axes: "xy").vertical_axis
  end

  test "y is only an elevation when z already has the screen" do
    assert CoordMap.new(axes: "xyz").elevation?
    assert_not CoordMap.new(axes: "xy").elevation?
    assert_not CoordMap.new(axes: "xz").elevation?
  end

  test "axes have to be ones we know" do
    assert_not CoordMap.new(name: "x", axes: "abc").valid?
    assert CoordMap.new(name: "x", axes: "xy").valid?
  end

  test "a map counts one for one unless it says otherwise" do
    assert_equal 1.0, CoordMap.create!(name: "Plain").scale

    compressed = CoordMap.create!(name: "Compressed", scale: 8)
    assert_equal 8.0, compressed.scale

    assert_not CoordMap.new(name: "x", scale: 0).valid?, "a scale of nothing means nothing"
    assert_not CoordMap.new(name: "x", scale: -2).valid?
  end

  test "shapes can be imported as the settings they are made of" do
    map = CoordMap.create!(name: "Overworld")

    shapes = map.import_shapes([
      { name: "Emberfall", color: "#6ee7a8", points: [[-341, -971], [-285, -991], [-273, -1033]] },
      { name: "Ironreach", color: "#c084fc", points: [[10, 20], [30, 40], [50, 60]], opacity: 40 },
    ])

    assert_equal 2, map.coord_shapes.count
    assert_equal ["Emberfall", "Ironreach"], shapes.map(&:name)
    assert shapes.first.polygon?, "a shape is a polygon unless it says otherwise"
    assert_equal [[-341, nil, -971], [-285, nil, -991], [-273, nil, -1033]], shapes.first.points
    assert_equal 40, shapes.last.opacity
  end

  test "importing again redraws what it drew before rather than doubling it" do
    map = CoordMap.create!(name: "Overworld")
    map.import_shapes([{ name: "Emberfall", color: "#6ee7a8", points: [[0, 0], [1, 0], [1, 1]] }])

    map.import_shapes([{ name: "Emberfall", color: "#ff6b6b", points: [[0, 0], [2, 0], [2, 2]] }])

    assert_equal 1, map.coord_shapes.count
    assert_equal "#ff6b6b", map.coord_shapes.first.color
    assert_equal [[0, nil, 0], [2, nil, 0], [2, nil, 2]], map.coord_shapes.first.points
  end

  test "an unnamed shape is drawn rather than mistaken for the last one" do
    map = CoordMap.create!(name: "Overworld")
    points = [{ points: [[0, 0], [1, 0], [1, 1]], color: "#fff" }]

    map.import_shapes(points)
    map.import_shapes(points)

    assert_equal 2, map.coord_shapes.count
  end

  test "nothing is imported if one of them cannot be drawn" do
    map = CoordMap.create!(name: "Overworld")

    assert_raises(ActiveRecord::RecordInvalid) do
      map.import_shapes([
        { name: "Fine", color: "#fff", points: [[0, 0], [1, 0], [1, 1]] },
        { name: "Two points is no polygon", color: "#fff", points: [[0, 0], [1, 1]] },
      ])
    end

    assert_equal 0, map.coord_shapes.count
  end
end
