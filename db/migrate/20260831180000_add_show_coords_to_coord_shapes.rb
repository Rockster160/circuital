class AddShowCoordsToCoordShapes < ActiveRecord::Migration[8.0]
  def change
    # Whether a polygon labels each of its corners on the map
    add_column :coord_shapes, :show_coords, :boolean, default: false, null: false
  end
end
