# == Schema Information
#
# Table name: coord_maps
#
#  id            :bigint           not null, primary key
#  axes          :text             default("xyz"), not null
#  friendly_url  :text
#  name          :text
#  scale         :float            default(1.0), not null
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
end
