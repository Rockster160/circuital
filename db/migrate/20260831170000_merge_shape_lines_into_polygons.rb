class MergeShapeLinesIntoPolygons < ActiveRecord::Migration[8.0]
  def up
    # A path and an area are the same list of points, so they became one kind
    # with a switch for whether it closes up and gets shaded
    add_column :coord_shapes, :closed, :boolean, default: true, null: false

    CoordShape.reset_column_information
    # kind 2 used to be "line" and is now "vector". Anything that was a line
    # drawn from points is really an open polygon.
    CoordShape.where(kind: 2).each do |shape|
      next unless shape.geometry&.dig("type") == "points"

      shape.update_columns(kind: 0, closed: false)
    end
  end

  def down
    remove_column :coord_shapes, :closed
  end
end
