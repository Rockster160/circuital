class CreateWorlds < ActiveRecord::Migration[8.0]
  def up
    create_table :worlds do |t|
      t.text :name
      t.text :friendly_url, index: { unique: true }

      # Where you are right now, and which of the world's maps you are on.
      # Which map, rather than which kind of place: a map is whatever its
      # owner called it.
      t.float :here_x
      t.float :here_y
      t.float :here_z
      t.float :here_yaw
      t.datetime :here_at
      t.bigint :here_map_id

      t.timestamps
    end

    add_reference :coord_maps, :world, foreign_key: true, null: true

    CoordMap.reset_column_information
    World.reset_column_information
    group_existing_maps

    remove_column :coord_maps, :here_x
    remove_column :coord_maps, :here_y
    remove_column :coord_maps, :here_z
    remove_column :coord_maps, :here_yaw
    remove_column :coord_maps, :here_at
    remove_column :coord_maps, :here_dimension
  end

  def down
    add_column :coord_maps, :here_x, :float
    add_column :coord_maps, :here_y, :float
    add_column :coord_maps, :here_z, :float
    add_column :coord_maps, :here_yaw, :float
    add_column :coord_maps, :here_at, :datetime
    add_column :coord_maps, :here_dimension, :text

    remove_reference :coord_maps, :world
    drop_table :worlds
  end

  private

  # Maps that were named after the world they belong to are gathered under it,
  # and lose the prefix - "EverHaven Nether" in world "EverHaven" is just
  # "Nether". A name with nothing left after that keeps what it had.
  def group_existing_maps
    CoordMap.order(:id).each do |map|
      world_name = map.name.to_s.split(/[\s(]/).first.presence || map.name
      world = World.find_or_create_by!(name: world_name) do |fresh|
        fresh.friendly_url = world_name.parameterize
      end

      trimmed = map.name.to_s.delete_prefix(world_name).gsub(/\A[\s()\-]+|[\s()\-]+\z/, "")
      map.update_columns(world_id: world.id, name: trimmed.presence || map.name)
    end
  end
end
