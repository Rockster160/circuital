# == Schema Information
#
# Table name: worlds
#
#  id             :bigint           not null, primary key
#  friendly_url   :text
#  here_at        :datetime
#  here_details   :json             not null
#  here_x         :float
#  here_y         :float
#  here_yaw       :float
#  here_z         :float
#  name           :text
#  streaming      :json             not null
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
  # A Minecraft world's dimensions, named the way the game reports them so a
  # position pushed from any of them lands on the right map without setup.
  # The Overworld and Nether are laid over each other, so whichever one you are
  # on shows the other underneath it; the End has nothing to line up with.
  MINECRAFT_MAPS = [
    { name: "Overworld", scale: 1, overlays: ["Nether"] },
    { name: "Nether",    scale: 8, overlays: ["Overworld"] },
    { name: "End",       scale: 1, overlays: [] },
  ].freeze

  # How any of them looks to someone opening it for the first time
  MINECRAFT_SETTINGS = {
    gridStep: :chunks,
  }.freeze

  # The kinds of entity a sender can stream, and whether the map wants each one
  # until somebody says otherwise. Mobs are what most people open the panel
  # for; dropped items and everything else are asked for when wanted, since a
  # sender only sends what is asked for.
  STREAMING = {
    mob:   true,
    item:  false,
    other: false,
  }.freeze

  has_many :coord_maps, dependent: :nullify
  has_many :reminders, dependent: :destroy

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

  # Found by name however it was written, so asking for the same world twice
  # gets the one already made rather than a second copy
  def self.named(name)
    return nil if name.blank?

    find_by("lower(name) = ?", name.to_s.downcase)
  end

  # Any already here are left alone, settings and all, so running it on a world
  # that has some of them only fills in the rest
  def add_minecraft_maps!
    transaction do
      maps = MINECRAFT_MAPS.to_h { |attributes|
        name = attributes[:name]
        [name, map_named(name) || coord_maps.create!(attributes.slice(:name, :scale))]
      }

      MINECRAFT_MAPS.each do |attributes|
        map = maps[attributes[:name]]
        next if map.settings.present?

        overlays = attributes[:overlays].map { |name| maps[name].friendly_url }
        map.update!(settings: MINECRAFT_SETTINGS.merge(overlays:))
      end

      update!(default_map: maps["Overworld"]) if default_map_id.nil?
    end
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
      details: here_details || {},
    }
  end

  # Every kind, on or off, however little of it has been changed
  def streaming
    STREAMING.to_h { |kind, wanted| [kind, super().fetch(kind.to_s, wanted)] }
  end

  # Only the kinds it names, and only as true or false. Under a row lock, since two
  # boxes ticked in quick succession are two requests, and each would otherwise write
  # back what it read before the other landed.
  def stream!(changes)
    changes = changes.to_h.stringify_keys.slice(*STREAMING.keys.map(&:to_s))
    cast = changes.transform_values { |value| ActiveModel::Type::Boolean.new.cast(value) == true }

    with_lock { update!(streaming: self[:streaming].merge(cast)) }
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
      here_details: attrs[:x].nil? ? {} : (attrs[:details] || {}),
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
  def move_here(x:, y: nil, z: nil, yaw: nil, map: nil, at: nil, details: nil)
    return :nowhere if x.nil?

    with_lock { take_position(x:, y:, z:, yaw:, map:, at:, details:) }
  end

  private

  # Held inside the row lock, so two messages handled at the same moment
  # cannot both read the old position and both decide they are the newer one
  def take_position(x:, y:, z:, yaw:, map:, at:, details:)
    return :stale if at && here_at && at < here_at

    on = map.present? ? map_named(map) : (here_map || default_map)
    return :unknown_map if map.present? && on.nil?

    update!(here: { x:, y:, z:, yaw:, map_id: on&.id, at: at, details: details })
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
