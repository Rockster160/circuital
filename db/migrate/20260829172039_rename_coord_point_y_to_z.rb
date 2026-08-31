class RenameCoordPointYToZ < ActiveRecord::Migration[8.0]
  def change
    rename_column :coord_points, :y, :z
  end
end
