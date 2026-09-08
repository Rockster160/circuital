# == Schema Information
#
# Table name: coord_maps
#
#  id            :bigint           not null, primary key
#  axes          :text             default("xyz"), not null
#  dimension     :text
#  friendly_url  :text
#  name          :text
#  created_at    :datetime         not null
#  updated_at    :datetime         not null
#  home_point_id :bigint
#
# Indexes
#
#  index_coord_maps_on_friendly_url   (friendly_url) UNIQUE
#  index_coord_maps_on_home_point_id  (home_point_id)
#
# Foreign Keys
#
#  fk_rails_...  (home_point_id => coord_points.id) ON DELETE => nullify
#
class CoordMap < ApplicationRecord
  # Which of the three coordinates this map actually uses. x is always the
  # horizontal axis; the second letter is drawn up/down the screen. "xyz" adds
  # y on top of that as elevation, which drives the drawing order.
  AXES = %w[xz xy xyz].freeze
  DIMENSIONS = %w[overworld nether end].freeze

  has_many :coord_points, dependent: :destroy
  has_many :coord_shapes, dependent: :destroy

  # Where the points list counts outward from. Left alone when the point it
  # names is deleted, so nothing else has to know about it.
  belongs_to :home_point, class_name: "CoordPoint", optional: true

  validates :axes, inclusion: { in: AXES }
  validates :dimension, inclusion: { in: DIMENSIONS }, allow_blank: true

  before_save :update_friendly_url, if: :will_save_change_to_name?

  def to_param
    friendly_url || id.to_s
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

  # Nether is 8 overworld blocks to 1, so a map knows how to convert its own
  # coordinates into the paired dimension.
  def coordinate_ratio
    dimension == "nether" ? 8.0 : (1.0 / 8)
  end

  # How many overworld blocks one block on this map covers, which is what lets
  # two maps of different dimensions be laid over each other.
  def overworld_scale
    dimension == "nether" ? 8.0 : 1.0
  end

  def paired_dimension
    return nil if dimension.blank? || dimension == "end"

    dimension == "nether" ? "overworld" : "nether"
  end

  private

  def update_friendly_url
    self.friendly_url = name.parameterize if name.present?
  end
end
