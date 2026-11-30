# Where you are, as a sender writes it.
#
# The same reading whether it came over the socket or was posted, so that
# streaming a position and posting one cannot drift apart.
#
# Anything beyond the position itself is kept as it came and shown alongside
# it. What is worth saying about a player is the sender's business, not ours -
# a level, how much experience, whatever else it has to hand.
class HereReport
  # The position itself, and `action`, which is the socket's own word for
  # which method a message is calling rather than anything a sender said
  KNOWN = %w[coords x y z yaw map at action].freeze

  def initialize(world, data, on: nil)
    @world = world
    @data = data.to_h.stringify_keys
    @on = on
  end

  def position
    x, y, z = coordinates

    {
      x: x,
      y: y,
      z: z,
      yaw: @data["yaw"].presence&.to_f,
      map: @data["map"].presence || @on&.name,
      at: World.parse_time(@data["at"]),
      details: @data.except(*KNOWN),
    }
  end

  private

  # Pasted whole, or given axis by axis
  def coordinates
    axes = (@on || @world.default_map)&.axes || "xyz"
    parsed = Coordinates.parse(@data["coords"], axes: axes) if @data["coords"].present?

    parsed || @data.values_at("x", "y", "z").map { |value| value.presence&.to_f }
  end
end
