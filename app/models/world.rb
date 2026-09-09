# == Schema Information
#
# Table name: worlds
#
#  id             :bigint           not null, primary key
#  friendly_url   :text
#  here_at        :datetime
#  here_x         :float
#  here_y         :float
#  here_yaw       :float
#  here_z         :float
#  name           :text
#  created_at     :datetime         not null
#  updated_at     :datetime         not null
#  default_map_id :bigint
#  here_map_id    :bigint
#
# Indexes
#
#  index_worlds_on_default_map_id  (default_map_id)
#  index_worlds_on_friendly_url    (friendly_url) UNIQUE
#
# Foreign Keys
#
#  fk_rails_...  (default_map_id => coord_maps.id) ON DELETE => nullify
#
class World < ApplicationRecord
  has_many :coord_maps, dependent: :nullify

  belongs_to :here_map, class_name: "CoordMap", optional: true

  # Every other map's scale is measured against this one, and it is what a
  # world's own address shows
  belongs_to :default_map, class_name: "CoordMap", optional: true

  validates :name, presence: true

  before_validation :update_friendly_url, if: :will_save_change_to_name?
  after_update :rename_maps, if: :saved_change_to_friendly_url?

  def to_param
    friendly_url || id.to_s
  end

  # Unix time from a sender, in seconds or milliseconds - told apart by size,
  # since a seconds value for any plausible date is far below this. An ISO
  # string is still understood, for anything that would rather send one.
  def self.parse_time(value)
    return nil if value.blank?
    return value if value.respond_to?(:to_time) && !value.is_a?(String) && !value.is_a?(Numeric)

    number = Float(value, exception: false)
    return Time.zone.at(number > 1e11 ? number / 1000.0 : number) if number

    Time.zone.parse(value.to_s)
  end

  # Falls back so a world always shows something, even if the map it named has
  # since been deleted
  def default_map
    super || coord_maps.order(:id).first
  end

  def map_named(name)
    return nil if name.blank?

    coord_maps.find_by(friendly_url: name) ||
      coord_maps.find_by("lower(name) = ?", name.to_s.downcase) ||
      coord_maps.find_by(friendly_url: "#{friendly_url}-#{name.to_s.parameterize}")
  end

  def here
    return nil if here_x.nil?

    {
      x: here_x,
      y: here_y,
      z: here_z,
      yaw: here_yaw,
      map: here_map&.name,
      at: here_at && (here_at.to_f * 1000).round,
    }
  end

  def here=(attrs)
    attrs = attrs.to_h.symbolize_keys

    assign_attributes(
      here_x: attrs[:x],
      here_y: attrs[:y],
      here_z: attrs[:z],
      here_yaw: attrs[:yaw] && Coordinates.wrap_degrees(attrs[:yaw]),
      here_map_id: attrs[:map_id],
      here_at: attrs[:x].nil? ? nil : (attrs[:at] || Time.current),
    )
  end

  # Takes a reported position, or says why it did not.
  #
  # Nothing is queued: each one simply overwrites the last, and anything older
  # than what is already held is dropped. Messages on one connection are
  # handled concurrently, so an older one really can arrive last - it is the
  # sender's own stamp that decides, not the order we happened to hear them.
  #
  # That stamp is taken as given. A sender whose clock runs ahead of ours, or
  # behind it, is still the one that knows what order it sent things in.
  #
  # Naming a map is how you move between the world's maps; leaving it out
  # keeps you on the one you were already on.
  def move_here(x:, y: nil, z: nil, yaw: nil, map: nil, at: nil)
    return :nowhere if x.nil?

    with_lock { take_position(x:, y:, z:, yaw:, map:, at:) }
  end

  private

  # Held inside the row lock, so two messages handled at the same moment
  # cannot both read the old position and both decide they are the newer one
  def take_position(x:, y:, z:, yaw:, map:, at:)
    return :stale if at && here_at && at < here_at

    on = map.present? ? map_named(map) : (here_map || default_map)
    return :unknown_map if map.present? && on.nil?

    update!(here: { x:, y:, z:, yaw:, map_id: on&.id, at: at })
    :moved
  end

  def update_friendly_url
    return if name.blank?

    self.friendly_url = FriendlyUrl.unique(name.parameterize, World, id)
  end

  # A map's address carries its world, so renaming the world moves its maps
  def rename_maps
    coord_maps.each(&:save!)
  end
end
