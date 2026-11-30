# == Schema Information
#
# Table name: coord_maps
#
#  id            :bigint           not null, primary key
#  axes          :text             default("xyz"), not null
#  friendly_url  :text
#  name          :text
#  scale         :float            default(1.0), not null
#  settings      :json             not null
#  created_at    :datetime         not null
#  updated_at    :datetime         not null
#  home_point_id :bigint
#  world_id      :bigint
#
# Indexes
#
#  index_coord_maps_on_friendly_url   (friendly_url) UNIQUE
#  index_coord_maps_on_home_point_id  (home_point_id)
#  index_coord_maps_on_world_id       (world_id)
#
# Foreign Keys
#
#  fk_rails_...  (home_point_id => coord_points.id) ON DELETE => nullify
#  fk_rails_...  (world_id => worlds.id)
#
class CoordMap < ApplicationRecord
  # Which of the three coordinates this map actually uses. x is always the
  # horizontal axis; the second letter is drawn up/down the screen. "xyz" adds
  # y on top of that as elevation, which drives the drawing order.
  AXES = %w[xz xy xyz].freeze

  # Every map sits in a world. Making one without naming a world simply makes
  # a world for it, so nothing extra is needed to get started.
  belongs_to :world

  has_many :coord_points, dependent: :destroy
  has_many :coord_shapes, dependent: :destroy

  # Where the points list counts outward from. Left alone when the point it
  # names is deleted, so nothing else has to know about it.
  belongs_to :home_point, class_name: "CoordPoint", optional: true

  validates :axes, inclusion: { in: AXES }
  # How many blocks of the world's default map one block of this map covers
  validates :scale, numericality: { greater_than: 0 }

  attr_accessor :make_default

  after_create { world.update!(default_map_id: id) if make_default }

  before_validation :ensure_world
  before_validation :update_friendly_url, if: -> { will_save_change_to_name? || will_save_change_to_world_id? || friendly_url.blank? }

  def to_param
    friendly_url || id.to_s
  end

  # Shapes from somewhere other than the form - a scrape, an export, a file
  # someone has - each given as the attributes a shape is made of, points and
  # all. Anything already here under the same name is redrawn in place, so an
  # import run again leaves one of each rather than a second copy on top.
  def import_shapes(shapes)
    transaction do
      Array(shapes).map do |attributes|
        attributes = attributes.to_h.symbolize_keys
        named = attributes[:name].presence

        shape = named ? coord_shapes.find_or_initialize_by(name: named) : coord_shapes.new
        shape.update!(attributes)
        shape
      end
    end
  end

  # The world axis drawn down the screen
  def vertical_axis
    axes.include?("z") ? "z" : "y"
  end

  # y is only an elevation when something else is already using the screen
  def elevation?
    axes == "xyz"
  end

  def uses?(axis)
    axes.include?(axis.to_s)
  end

  def default_for_world?
    world&.default_map_id == id
  end

  # Set from the map's own form, the way a point is made home
  def default=(value)
    return if value.nil?

    wanted = ActiveModel::Type::Boolean.new.cast(value)
    # A new map has no id to point the world at until it has been saved
    return self.make_default = wanted unless persisted?

    world.update!(default_map_id: wanted ? id : nil) if wanted || default_for_world?
  end

  def default
    default_for_world?
  end

  private

  def ensure_world
    return if world.present?

    self.world = World.new(name: name.presence || "Map")
  end

  # A map's address carries the world it is in, unless it is named after it
  def update_friendly_url
    return if name.blank?

    base = [world&.friendly_url, name.parameterize].compact.uniq.join("-")
    self.friendly_url = FriendlyUrl.unique(base, CoordMap, id)
  end
end
