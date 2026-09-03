class AddHeightAndTagsToCoordPoints < ActiveRecord::Migration[8.0]
  def change
    # y is elevation. x/z stay the horizontal pair, matching Minecraft.
    add_column :coord_points, :y, :float
    # Drawn above everything regardless of elevation
    add_column :coord_points, :pinned, :boolean, default: false, null: false
    add_column :coord_points, :tags, :text, array: true, default: []

    add_index :coord_points, :tags, using: :gin
  end
end
