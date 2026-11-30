class AddSettingsToCoordMaps < ActiveRecord::Migration[8.0]
  # How the map is looked at by anyone who has not chosen for themselves yet -
  # the grid, which of the world's other maps are laid over it. A browser's own
  # choices still win; these only fill in what it has never set.
  def change
    add_column :coord_maps, :settings, :json, default: {}, null: false
  end
end
