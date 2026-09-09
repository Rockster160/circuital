class AddDefaultMapToWorlds < ActiveRecord::Migration[8.0]
  def up
    # The map every other map's scale is measured against
    add_reference :worlds, :default_map, null: true,
                  foreign_key: { to_table: :coord_maps, on_delete: :nullify }

    World.reset_column_information
    World.includes(:coord_maps).find_each do |world|
      chosen = world.coord_maps.find_by(scale: 1.0) || world.coord_maps.order(:id).first
      world.update_columns(default_map_id: chosen.id) if chosen
    end
  end

  def down
    remove_reference :worlds, :default_map
  end
end
