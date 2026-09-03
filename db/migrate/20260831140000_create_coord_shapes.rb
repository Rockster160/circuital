class CreateCoordShapes < ActiveRecord::Migration[8.0]
  def change
    create_table :coord_shapes do |t|
      t.references :coord_map, foreign_key: true
      t.integer :kind, default: 0, null: false
      t.text :name
      t.text :color
      t.integer :opacity, default: 20, null: false

      # What the author typed - coordinates one per line, or a formula
      t.text :definition
      # ...parsed into something the canvas can draw without re-reading it
      t.jsonb :geometry

      t.float :center_x
      t.float :center_y
      t.float :center_z
      t.float :radius

      # A line can run past its end points to the edge of the view
      t.boolean :extend_start, default: false, null: false
      t.boolean :extend_end, default: false, null: false

      t.timestamps
    end
  end
end
