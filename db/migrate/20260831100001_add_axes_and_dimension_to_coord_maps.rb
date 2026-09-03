class AddAxesAndDimensionToCoordMaps < ActiveRecord::Migration[8.0]
  def up
    # Which coordinates a map uses: "xz" and "xy" are flat, "xyz" adds elevation
    add_column :coord_maps, :axes, :text, default: "xyz", null: false
    add_column :coord_maps, :dimension, :text

    # Every existing map was built as a Minecraft overworld/nether pair
    CoordMap.reset_column_information
    CoordMap.update_all(axes: "xyz")
    CoordMap.where("friendly_url ILIKE ? OR name ILIKE ?", "%nether%", "%nether%")
            .update_all(dimension: "nether")
    CoordMap.where(dimension: nil).update_all(dimension: "overworld")
  end

  def down
    remove_column :coord_maps, :axes
    remove_column :coord_maps, :dimension
  end
end
