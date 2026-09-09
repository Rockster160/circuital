require "application_system_test_case"

class CoordMapIndexTest < ApplicationSystemTestCase
  test "the list says which world each map is in" do
    ours = World.create!(name: "Ours")
    surface = ours.coord_maps.create!(name: "Overworld")
    ours.coord_maps.create!(name: "Nether", scale: 8)
    surface.coord_points.create!(x: 1, y: 2, z: 3, color: "#fff", shape: :circle)
    ours.update!(default_map: surface)

    alone = CoordMap.create!(name: "Somewhere")

    visit coord_maps_path

    # Grouped under its world, rather than a flat list with no clue where
    # anything belongs
    ours_group = find(".world-group", text: "Ours")
    assert ours_group.has_text?("2 maps")
    assert_equal ["Overworld", "Nether"], ours_group.all(".map-name").map(&:text)

    assert ours_group.find(".item-card", text: "Overworld").has_text?("default")
    assert ours_group.find(".item-card", text: "Nether").has_text?("×8")
    assert ours_group.find(".item-card", text: "Overworld").has_text?("1 point")

    # A map made on its own still gets a world, and says so
    assert_selector ".world-group", text: alone.world.name
    assert_link href: coord_map_path(alone)
  end
end
