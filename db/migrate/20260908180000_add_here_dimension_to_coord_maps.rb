class AddHereDimensionToCoordMaps < ActiveRecord::Migration[8.0]
  def change
    # Which dimension the position was reported from. Walking into another one
    # means you are no longer anywhere on this map.
    add_column :coord_maps, :here_dimension, :text
  end
end
