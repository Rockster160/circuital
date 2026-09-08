class AddHomePointToCoordMaps < ActiveRecord::Migration[8.0]
  def change
    # Where the points list starts counting outward from. Deleting that point
    # simply leaves the map without one, rather than being refused.
    add_reference :coord_maps, :home_point, null: true,
                  foreign_key: { to_table: :coord_points, on_delete: :nullify }
  end
end
