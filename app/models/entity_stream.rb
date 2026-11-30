# A list of entities on its way to everyone watching.
#
# Nothing here is written down, and there is no table behind it. Entities are
# whatever is moving around the world right now: the list is replaced whole
# several times a second, nothing ever asks for one by name, and anything half
# a minute old is thrown away unread. Keeping that in a database would be a
# great deal of reading and writing to arrive back at what was already in the
# message.
#
# So a push is read, checked and passed straight on. What arrives is what goes
# out, and what nobody heard is simply gone.
class EntityStream
  # How long a list is worth looking at. Nothing new for this long and what is
  # on screen is a picture of the past, so it comes off the map rather than
  # quietly lying about where things are.
  STALE_AFTER = 30.seconds

  # What a sender may call an entity's kind. It is worth taking under any of
  # these: without one, a mob with no name of its own has nothing to be
  # called, and "Entity" is no use to anybody.
  TYPE_KEYS = %w[type entity_type entityType].freeze

  # What an entity is made of here. Anything else a sender includes is kept as
  # it came and shown alongside the rest - what is worth saying about a mob is
  # the sender's business, not ours.
  KNOWN = (TYPE_KEYS + %w[uuid kind name job color x y z yaw coords map]).freeze

  # Mob, dropped item or anything else, which is what decides whether a page
  # shows it. A sender that never says is sending mobs, which is all there was
  # to send before there was any choice.
  KINDS = World::STREAMING.keys.map(&:to_s).freeze

  # Nobody has said anything. Not an empty world - an unheard-from one.
  def self.nothing
    { entities: [], at: nil, stale_after: (STALE_AFTER.to_f * 1000).round }
  end

  attr_reader :world, :unknown

  def initialize(world, data)
    @world = world
    data = data.to_h.stringify_keys
    @list = data["entities"]
    @map = data["map"]
    @at = World.parse_time(data["at"])
  end

  # :streamed, or why not
  def outcome
    @outcome ||= read
  end

  def payload
    return nil unless outcome == :streamed

    { entities: @entities, at: stamp, stale_after: self.class.nothing[:stale_after] }
  end

  private

  # Read whole before any of it is passed on, so a list with one bad entry in
  # it is refused rather than half delivered
  def read
    return :nothing_sent unless @list.is_a?(Array)

    fallback = @map.present? ? named_map(@map) : (world.here_map || world.default_map)
    return :unknown_map if @map.present? && fallback.nil?

    entities = []
    @list.each do |entry|
      entry = entry.to_h.stringify_keys
      uuid = entry["uuid"].to_s.strip
      return :unnamed if uuid.blank?

      # An entity can say which map it is on; most of them will not, and are
      # taken to be on the same one you are
      on = entry["map"].present? ? named_map(entry["map"]) : fallback
      return :unknown_map if entry["map"].present? && on.nil?

      entities << one(entry, uuid, on)
    end

    # One of each: the last thing a list says about something is what it is
    @entities = entities.index_by { |entity| entity[:uuid] }.values
    :streamed
  end

  def one(entry, uuid, on)
    pasted = Coordinates.parse(entry["coords"]) if entry["coords"].present?
    x, y, z = pasted || entry.values_at("x", "y", "z").map { |value| number(value) }

    {
      uuid: uuid,
      kind: KINDS.include?(entry["kind"].to_s) ? entry["kind"].to_s : "mob",
      name: entry["name"].presence,
      type: entry.values_at(*TYPE_KEYS).compact.first.presence,
      job: entry["job"].presence,
      color: entry["color"].presence,
      x: x,
      y: y,
      z: z,
      yaw: number(entry["yaw"])&.then { |yaw| Coordinates.wrap_degrees(yaw) },
      map: on&.name,
      details: entry.except(*KNOWN),
    }
  end

  # A list names a handful of maps between hundreds of entities, so each name
  # is looked up once however many of them say it
  def named_map(name)
    @named ||= {}
    @named.fetch(name) do
      @named[name] = world.map_named(name).tap { |found| @unknown ||= name if found.nil? }
    end
  end

  # The sender's own stamp if it gave one, so that a browser can tell which of
  # two lists is the newer however they land
  def stamp
    ((@at || Time.current).to_f * 1000).round
  end

  def number(value)
    return nil if value.nil? || value == ""

    Float(value, exception: false)
  end
end
