class AddMapForCoords < ActiveRecord::Migration[8.0]
  def change
    create_table :coord_maps do |t|
      t.text :name

      t.timestamps
    end

    add_reference :coord_points, :coord_map, foreign_key: { to_table: :coord_maps }
  end
end
