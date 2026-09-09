# One stream for a whole world, so that something reporting a position does
# not need to know which of the world's maps it is on - it says, and every map
# works out for itself whether that means it.
#
# It is a channel of its own so a stream does not drag every point and shape
# along on each tick.
class HereChannel < ApplicationCable::Channel
  def self.stream_name(world_id)
    "here_#{world_id}"
  end

  PROBLEMS = {
    nowhere: ->(*) { "needs a position, as coords or x/y/z" },
    unknown_map: ->(world, data) { "#{data["map"]} is not a map in #{world.name}" },
  }.freeze

  def self.broadcast(world)
    ActionCable.server.broadcast(stream_name(world.friendly_url), { here: world.here })
  end

  def subscribed
    stream_from HereChannel.stream_name(params[:world])

    # So a fresh connection knows where things stand
    transmit({ here: world.here })
  end

  # Pushed as often as anything likes. Every one is answered with a broadcast
  # of where the world now says you are, which is how the sender knows it
  # landed - and what everyone else is looking at.
  #
  # Anything wrong with the push goes back to whoever sent it, and to nobody
  # else, so the broadcast stays nothing but the position.
  def push(data)
    outcome = world.move_here(**position(data))
    complaint = PROBLEMS[outcome]

    transmit({ error: complaint.call(world, data) }) if complaint

    HereChannel.broadcast(world.reload)
  end

  private

  def world
    @world ||= World.find_by!(friendly_url: params[:world])
  end

  def position(data)
    axes = world.default_map&.axes || "xyz"
    parsed = Coordinates.parse(data["coords"], axes: axes) if data["coords"].present?
    x, y, z = parsed || [data["x"], data["y"], data["z"]].map { |value| value&.to_f }

    {
      x: x,
      y: y,
      z: z,
      yaw: data["yaw"]&.to_f,
      map: data["map"],
      at: World.parse_time(data["at"]),
    }
  end
end
