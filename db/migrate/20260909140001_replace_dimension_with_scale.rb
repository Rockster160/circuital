class ReplaceDimensionWithScale < ActiveRecord::Migration[8.0]
  def up
    # How many of the world's blocks one block of this map covers. A map at
    # eight to one says eight; nothing here knows what that means.
    add_column :coord_maps, :scale, :float, default: 1.0, null: false

    execute "UPDATE coord_maps SET scale = 8.0 WHERE dimension = 'nether'"

    remove_column :coord_maps, :dimension
  end

  def down
    add_column :coord_maps, :dimension, :text
    execute "UPDATE coord_maps SET dimension = 'nether' WHERE scale = 8.0"
    remove_column :coord_maps, :scale
  end
end
