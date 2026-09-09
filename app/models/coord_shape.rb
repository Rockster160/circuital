# == Schema Information
#
# Table name: coord_shapes
#
#  id           :bigint           not null, primary key
#  center_x     :float
#  center_y     :float
#  center_z     :float
#  closed       :boolean          default(TRUE), not null
#  color        :text
#  definition   :text
#  extend_end   :boolean          default(FALSE), not null
#  extend_start :boolean          default(FALSE), not null
#  geometry     :jsonb
#  kind         :integer          default("polygon"), not null
#  name         :text
#  notes        :text
#  opacity      :integer          default(20), not null
#  radius       :float
#  show_coords  :boolean          default(FALSE), not null
#  created_at   :datetime         not null
#  updated_at   :datetime         not null
#  coord_map_id :bigint
#
# Indexes
#
#  index_coord_shapes_on_coord_map_id  (coord_map_id)
#
# Foreign Keys
#
#  fk_rails_...  (coord_map_id => coord_maps.id)
#
class CoordShape < ApplicationRecord
  belongs_to :coord_map

  # A polygon is any run of points, closed and shaded or left open as a path.
  # A vector is a single line described rather than plotted.
  enum :kind, {
    polygon: 0,
    circle:  1,
    vector:  2,
  }

  validates :color, :kind, presence: true
  validates :opacity, numericality: { in: 0..100 }
  validate :definition_is_usable

  before_validation :build_geometry

  def points
    geometry&.dig("points") || []
  end

  # Points from somewhere other than the box someone typed in - an import, a
  # paste, another map - written out as the definition so there is still only
  # one thing anything has to read. Each one is a pair or a triple, or a line
  # of text if that is what the caller already has.
  def points=(coordinates)
    self.definition = Array(coordinates).map { |point|
      point.is_a?(::String) ? point : Array(point).compact.join(" ")
    }.join("\n")
  end

  def formula?
    geometry&.dig("type") == "formula"
  end

  def vector_geometry?
    geometry&.dig("type") == "vector"
  end

  private

  # A circle is described by its own fields rather than typed out, but it is
  # normalised into the same geometry so the canvas has one thing to read.
  def build_geometry
    if circle?
      self.geometry = {
        "type" => "circle",
        "center" => [center_x, center_y, center_z],
        "radius" => radius,
      }
      return
    end

    parser = Parser.new(definition, axes: coord_map&.axes || "xyz")
    self.geometry = parser.call
    @definition_errors = parser.errors
  end

  def definition_is_usable
    @definition_errors.to_a.each { |message| errors.add(:definition, message) }

    case kind
    when "circle"
      errors.add(:radius, "must be more than zero") unless radius.to_f.positive?
      errors.add(:center_x, "is needed") if center_x.nil?
    when "polygon"
      needed = closed ? 3 : 2
      if points.length < needed
        errors.add(:definition, "needs at least #{needed == 3 ? "three" : "two"} points")
      end
    when "vector"
      unless formula? || vector_geometry?
        errors.add(:definition, 'needs a start and a bearing, like "0 70 0 -> 135", or a formula')
      end
    end
  end
end
