class AddNotesToPointsAndShapes < ActiveRecord::Migration[8.0]
  def change
    add_column :coord_points, :notes, :text
    add_column :coord_shapes, :notes, :text
  end
end
