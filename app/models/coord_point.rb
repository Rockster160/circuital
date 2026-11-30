# == Schema Information
#
# Table name: coord_points
#
#  id           :bigint           not null, primary key
#  color        :text
#  icon         :text
#  name         :text
#  notes        :text
#  pinned       :boolean          default(FALSE), not null
#  shape        :integer          default("circle")
#  tags         :text             default([]), is an Array
#  x            :float
#  y            :float
#  z            :float
#  created_at   :datetime         not null
#  updated_at   :datetime         not null
#  coord_map_id :bigint
#
# Indexes
#
#  index_coord_points_on_coord_map_id  (coord_map_id)
#  index_coord_points_on_tags          (tags) USING gin
#
# Foreign Keys
#
#  fk_rails_...  (coord_map_id => coord_maps.id)
#

class CoordPoint < ApplicationRecord
  DEFAULT_COLOR = "#0160FF".freeze

  attr_accessor :after_create_attrs
  def after_create_attrs = @after_create_attrs ||= {}

  belongs_to :coord_map
  # Lines
  has_many :lines_from, class_name: "CoordLine", foreign_key: :line_from_id, dependent: :destroy
  has_many :lines_to, class_name: "CoordLine", foreign_key: :line_to_id, dependent: :destroy
  # Points
  has_many :line_tos, through: :lines_from, source: :line_to
  has_many :line_froms, through: :lines_to, source: :line_from

  validates :x, :color, :shape, presence: true
  validate :vertical_coordinate_present
  validate :coords_are_readable
  validate :icon_is_a_marker

  before_validation :apply_defaults

  after_create { |point| point.update!(after_create_attrs) if after_create_attrs.present? }

  enum :shape, {
    circle:   0,
    triangle: 1,
    square:   2,
    star:     3,
  }

  def line_to_ids
    line_tos.ids
  end

  def connect_to_id=(new_id)
    return unless new_id.present?
    return after_create_attrs[:connect_to_id] = new_id unless persisted?

    lines_from.create(line_to_id: new_id)
  end

  def connect_from_id=(new_id)
    return unless new_id.present?
    return after_create_attrs[:connect_from_id] = new_id unless persisted?

    lines_to.create(line_from_id: new_id)
  end

  # Makes this the point the list counts outward from, or clears it
  def home=(value)
    return if value.nil?
    return after_create_attrs[:home] = value unless persisted?

    wanted = ActiveModel::Type::Boolean.new.cast(value)
    coord_map.update!(home_point_id: wanted ? id : nil) if wanted || coord_map.home_point_id == id
  end

  def home
    coord_map&.home_point_id == id
  end

  # Undoes connect_to_id
  def disconnect_to_id=(old_id)
    return unless old_id.present?

    lines_from.where(line_to_id: old_id).destroy_all
  end

  # Undoes connect_from_id
  def disconnect_from_id=(old_id)
    return unless old_id.present?

    lines_to.where(line_from_id: old_id).destroy_all
  end

  def line_from_ids
    line_froms.ids
  end

  # Another point on exactly this spot of the same map, the oldest if there are several
  def self.on_same_spot_as(point)
    others = where(coord_map_id: point.coord_map_id, x: point.x, y: point.y, z: point.z)
    others = others.where.not(id: point.id) if point.persisted?

    others.order(:id).first
  end

  # Takes in another point dropped on this same spot, so one place stays one marker.
  # A name or icon it brings wins, anything it leaves blank keeps this one's, and its
  # lines come across. An unsaved point brings its lines as the connections it asked
  # for; a saved one is deleted once everything has moved over.
  def absorb!(other)
    transaction do
      update!(
        name:   other.name.presence || name,
        icon:   other.icon || icon,
        notes:  [notes, other.notes].compact_blank.uniq.join("\n\n").presence,
        tags:   tags | other.tags,
        pinned: pinned || other.pinned,
      )
      other.joined_ids(:to).each { |other_id| join(to: other_id) }
      other.joined_ids(:from).each { |other_id| join(from: other_id) }
      self.home = other.wants_home unless other.wants_home.nil?
      other.destroy! if other.persisted?
    end
  end

  # A point only needs the coordinates its map actually draws with
  def vertical_coordinate_present
    axis = coord_map&.vertical_axis || "z"
    return if public_send(axis).present?

    errors.add(axis, "can't be blank")
  end

  # One character is a marker; a sentence is a mistake. Counted in graphemes,
  # so an emoji built from several code points still counts as one thing.
  def icon_is_a_marker
    return if icon.blank?

    drawn = icon.grapheme_clusters.length
    return if drawn <= 2

    errors.add(:icon, "should be a character or two, not #{drawn}")
  end

  def coords_are_readable
    return if @coords.blank? || Coordinates.parse(@coords, axes: axes)

    errors.add(:coords, "#{@coords.strip.inspect} needs two or three numbers")
  end

  def axes
    coord_map&.axes || "xyz"
  end

  def apply_defaults
    self.color = DEFAULT_COLOR if color.blank?
  end

  # A whole coordinate in one go, so a line pasted out of the game can be sent
  # without being split up first
  def coords=(text)
    @coords = text.to_s
    parsed = Coordinates.parse(@coords, axes: axes)

    self.x, self.y, self.z = parsed if parsed
  end

  def icon=(value)
    super(value.to_s.strip.presence)
  end

  # Tags arrive from the form as a single comma separated string
  def tags=(value)
    value = value.split(",") if value.is_a?(String)

    super(Array(value).map { |tag| tag.to_s.strip.downcase }.reject(&:blank?).uniq)
  end

  protected

  def joined_ids(direction)
    return (direction == :to ? line_to_ids : line_from_ids) if persisted?

    Array(after_create_attrs[:"connect_#{direction}_id"]).compact_blank.map(&:to_i)
  end

  def wants_home
    persisted? ? (home || nil) : after_create_attrs[:home]
  end

  private

  # One line each way at most, and never from a point to itself
  def join(to: nil, from: nil)
    other_id = (to || from).to_i
    return if other_id == id

    if to
      lines_from.find_or_create_by!(line_to_id: other_id)
    else
      lines_to.find_or_create_by!(line_from_id: other_id)
    end
  end
end
