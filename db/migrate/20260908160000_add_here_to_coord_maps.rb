class AddHereToCoordMaps < ActiveRecord::Migration[8.0]
  def change
    # Where you are right now, and which way you are looking. Overwritten as
    # often as anything cares to say, and cleared when nothing is watching.
    add_column :coord_maps, :here_x, :float
    add_column :coord_maps, :here_y, :float
    add_column :coord_maps, :here_z, :float
    add_column :coord_maps, :here_yaw, :float
    add_column :coord_maps, :here_at, :datetime
  end
end
