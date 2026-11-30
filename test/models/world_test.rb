# == Schema Information
#
# Table name: worlds
#
#  id             :bigint           not null, primary key
#  friendly_url   :text
#  here_at        :datetime
#  here_details   :json             not null
#  here_x         :float
#  here_y         :float
#  here_yaw       :float
#  here_z         :float
#  name           :text
#  streaming      :json             not null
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

  test "a Minecraft world gets its three dimensions, and filling in twice adds nothing" do
    world = World.create!(name: "Fresh")
    world.coord_maps.create!(name: "Nether", scale: 8)

    world.add_minecraft_maps!
    world.add_minecraft_maps!

    assert_equal(
      { "Nether" => 8.0, "Overworld" => 1.0, "End" => 1.0 },
      world.coord_maps.order(:id).to_h { |map| [map.name, map.scale] },
    )
    assert_equal "Overworld", world.reload.default_map.name
    assert_equal "fresh-overworld", world.map_named("overworld").friendly_url
  end

  test "the Overworld and Nether each start laid over the other, on a chunk grid" do
    world = World.create!(name: "Layers")
    world.add_minecraft_maps!

    overworld, nether, the_end = %w[Overworld Nether End].map { |name| world.map_named(name) }
    assert_equal ["layers-nether"], overworld.settings["overlays"]
    assert_equal ["layers-overworld"], nether.settings["overlays"]
    assert_equal [], the_end.settings["overlays"]
    assert_equal "chunks", nether.settings["gridStep"]

    # Settings someone has already given a map are theirs
    nether.update!(settings: { "gridStep" => "decimal" })
    world.add_minecraft_maps!
    assert_equal({ "gridStep" => "decimal" }, nether.reload.settings)
  end

  test "mobs are streamed until somebody says otherwise, and nothing else is" do
    world = World.create!(name: "Streams")
    assert_equal({ mob: true, item: false, other: false }, world.streaming)

    world.stream!("item" => "true", "mob" => false, "dragon" => true)

    assert_equal({ mob: false, item: true, other: false }, world.reload.streaming)
    assert_equal({ "item" => true, "mob" => false }, world[:streaming], "only what was changed")
  end
end
