class AddIconToCoordPoints < ActiveRecord::Migration[8.0]
  def change
    # A character to draw instead of one of the built in shapes - an emoji, or
    # anything else that renders
    add_column :coord_points, :icon, :text
  end
end
