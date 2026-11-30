# == Schema Information
#
# Table name: coord_points
#
#  id           :bigint           not null, primary key
#  color        :text
#  icon         :text
#  name         :text
#  notes        :text
#  pinned       :boolean          default(FALSE), not null
#  shape        :integer          default("circle")
#  tags         :text             default([]), is an Array
#  x            :float
#  y            :float
#  z            :float
#  created_at   :datetime         not null
#  updated_at   :datetime         not null
#  coord_map_id :bigint
#
# Indexes
#
#  index_coord_points_on_coord_map_id  (coord_map_id)
#  index_coord_points_on_tags          (tags) USING gin
#
# Foreign Keys
#
#  fk_rails_...  (coord_map_id => coord_maps.id)
#
require "test_helper"

class CoordPointTest < ActiveSupport::TestCase
  test "tags arrive from the form as one string and come back tidy" do
    point = build(tags: " Base ,portal, BASE ,,")

    assert_equal ["base", "portal"], point.tags
  end

  test "tags can also be set as an array" do
    assert_equal ["mine"], build(tags: ["Mine"]).tags
  end

  test "a point only needs the coordinates its map draws with" do
    flat = CoordMap.create!(name: "Flat", axes: "xy")

    assert flat.coord_points.new(coords(x: 1, y: 2)).valid?
    assert_not flat.coord_points.new(coords(x: 1, z: 2)).valid?
  end

  test "an xz map still insists on z" do
    map = CoordMap.create!(name: "Top Down", axes: "xz")

    assert map.coord_points.new(coords(x: 1, z: 2)).valid?
    assert_not map.coord_points.new(coords(x: 1, y: 2)).valid?
  end

  test "disconnecting removes the line in either direction" do
    map = CoordMap.create!(name: "Lines")
    from = map.coord_points.create!(coords(x: 0, z: 0))
    to = map.coord_points.create!(coords(x: 1, z: 1))

    from.update!(connect_to_id: to.id)
    assert_equal [to.id], from.reload.line_to_ids

    to.update!(disconnect_from_id: from.id)
    assert_empty from.reload.line_to_ids

    from.update!(connect_to_id: to.id)
    from.update!(disconnect_to_id: to.id)
    assert_empty from.reload.line_to_ids
  end

  test "setting home releases whichever point held it before" do
    map = CoordMap.create!(name: "Home Map")
    first = map.coord_points.create!(coords(x: 0, z: 0, name: "First"))
    second = map.coord_points.create!(coords(x: 9, z: 9, name: "Second"))

    first.update!(home: true)
    assert_equal first.id, map.reload.home_point_id
    assert first.reload.home

    second.update!(home: true)
    assert_equal second.id, map.reload.home_point_id, "the newer one takes it"
    assert_not first.reload.home, "and the old one lets go"
  end

  test "saving another point neither steals nor clears home" do
    map = CoordMap.create!(name: "Home Map 2")
    home = map.coord_points.create!(coords(x: 0, z: 0, name: "Home"))
    other = map.coord_points.create!(coords(x: 9, z: 9, name: "Other"))
    home.update!(home: true)

    other.update!(home: false, name: "Renamed")

    assert_equal home.id, map.reload.home_point_id
  end

  test "a new point can be made home as it is created" do
    map = CoordMap.create!(name: "Home Map 3")
    point = map.coord_points.create!(coords(x: 1, z: 1, name: "Fresh", home: true))

    assert_equal point.id, map.reload.home_point_id
  end

  test "a saved point taken in by another on its spot hands over its lines and is gone" do
    map = CoordMap.create!(name: "Merge Map")
    before = map.coord_points.create!(coords(x: 0, z: 0, name: "Before"))
    kept = map.coord_points.create!(coords(x: 5, y: 15, z: 5, name: ""))
    dropped = map.coord_points.create!(coords(x: 5, y: 15, z: 5, name: "Portal", home: true))
    after = map.coord_points.create!(coords(x: 9, z: 9, name: "After"))
    before.update!(connect_to_id: kept.id)
    dropped.update!(connect_to_id: after.id)
    kept.update!(connect_to_id: dropped.id)

    assert_equal kept, CoordPoint.on_same_spot_as(dropped)
    kept.absorb!(dropped)

    assert_not CoordPoint.exists?(dropped.id)
    assert_equal "Portal", kept.reload.name
    assert_equal [after.id], kept.line_to_ids, "the line between the two goes with it"
    assert_equal [before.id], kept.line_from_ids
    assert_equal kept.id, map.reload.home_point_id
  end

  private

  def build(attrs)
    CoordMap.create!(name: "Tag Map").coord_points.new(coords(x: 1, z: 1).merge(attrs))
  end

  def coords(attrs)
    { color: "#ffffff", shape: :circle }.merge(attrs)
  end
end
