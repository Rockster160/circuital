# == Schema Information
#
# Table name: coord_maps
#
#  id            :bigint           not null, primary key
#  axes          :text             default("xyz"), not null
#  dimension     :text
#  friendly_url  :text
#  name          :text
#  created_at    :datetime         not null
#  updated_at    :datetime         not null
#  home_point_id :bigint
#
# Indexes
#
#  index_coord_maps_on_friendly_url   (friendly_url) UNIQUE
#  index_coord_maps_on_home_point_id  (home_point_id)
#
# Foreign Keys
#
#  fk_rails_...  (home_point_id => coord_points.id) ON DELETE => nullify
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

  test "axes and dimension have to be ones we know" do
    assert_not CoordMap.new(name: "x", axes: "abc").valid?
    assert_not CoordMap.new(name: "x", dimension: "moon").valid?
    assert CoordMap.new(name: "x", axes: "xy", dimension: "nether").valid?
    assert CoordMap.new(name: "x", dimension: nil).valid?
  end

  test "each dimension knows how to reach its pair" do
    nether = CoordMap.new(dimension: "nether")
    overworld = CoordMap.new(dimension: "overworld")

    assert_equal "overworld", nether.paired_dimension
    assert_equal 8.0, nether.coordinate_ratio

    assert_equal "nether", overworld.paired_dimension
    assert_in_delta 0.125, overworld.coordinate_ratio

    assert_nil CoordMap.new(dimension: "end").paired_dimension
    assert_nil CoordMap.new(dimension: nil).paired_dimension
  end
end
