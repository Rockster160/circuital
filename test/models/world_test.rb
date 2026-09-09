# == Schema Information
#
# Table name: worlds
#
#  id             :bigint           not null, primary key
#  friendly_url   :text
#  here_at        :datetime
#  here_x         :float
#  here_y         :float
#  here_yaw       :float
#  here_z         :float
#  name           :text
#  created_at     :datetime         not null
#  updated_at     :datetime         not null
#  default_map_id :bigint
#  here_map_id    :bigint
#
# Indexes
#
#  index_worlds_on_default_map_id  (default_map_id)
#  index_worlds_on_friendly_url    (friendly_url) UNIQUE
#
# Foreign Keys
#
#  fk_rails_...  (default_map_id => coord_maps.id) ON DELETE => nullify
#
require "test_helper"

class WorldTest < ActiveSupport::TestCase
  test "a map made without a world gets one of its own" do
    map = CoordMap.create!(name: "Lonely Map")

    assert map.world.present?, "nothing extra should be needed to make a map"
    assert_equal "Lonely Map", map.world.name
    assert_equal "lonely-map", map.friendly_url, "and its address is unchanged"
  end

  test "a map's address carries its world, unless it is named after it" do
    world = World.create!(name: "EverHaven")

    assert_equal "everhaven-nether", world.coord_maps.create!(name: "Nether").friendly_url
    assert_equal "everhaven", world.coord_maps.create!(name: "EverHaven").friendly_url
  end

  test "the same map name in two worlds does not clash" do
    first = World.create!(name: "First").coord_maps.create!(name: "Nether")
    second = World.create!(name: "Second").coord_maps.create!(name: "Nether")

    assert_equal "first-nether", first.friendly_url
    assert_equal "second-nether", second.friendly_url
  end

  test "two worlds of the same name are still told apart" do
    assert_equal "twins", World.create!(name: "Twins").friendly_url
    assert_equal "twins-2", World.create!(name: "Twins").friendly_url
  end

  test "moving a map to another world re-addresses it" do
    map = CoordMap.create!(name: "Caves")
    other = World.create!(name: "Deep")

    map.update!(world: other)

    assert_equal "deep-caves", map.reload.friendly_url
  end

  test "a map is found by its name or its address" do
    world = World.create!(name: "Named")
    caves = world.coord_maps.create!(name: "Caves")

    assert_equal caves, world.map_named("caves")
    assert_equal caves, world.map_named("Caves")
    assert_equal caves, world.map_named("named-caves")
    assert_nil world.map_named("nowhere")
  end

  test "a position needs somewhere to be, and stops at the map it names" do
    world = World.create!(name: "Moving")
    first = world.coord_maps.create!(name: "First")
    second = world.coord_maps.create!(name: "Second")

    assert_equal :nowhere, world.move_here(x: nil)
    assert_equal :moved, world.move_here(x: 1, z: 1)
    assert_equal first.id, world.here_map_id, "the world's first map, with nothing said"

    assert_equal :moved, world.move_here(x: 2, z: 2, map: "second")
    assert_equal second.id, world.reload.here_map_id

    assert_equal :unknown_map, world.move_here(x: 3, z: 3, map: "nowhere")
    assert_equal 2.0, world.reload.here_x, "and nothing moved"
  end
end
