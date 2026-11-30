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

  # Which kinds of entity are wanted rides along with every position, so a
  # sender that missed being told is put right by the next one it pushes
  def self.broadcast(world)
    ActionCable.server.broadcast(
      stream_name(world.friendly_url),
      { here: world.here, streaming: world.streaming },
    )
  end

  # On its own, so that nothing listening takes it for a position: a sender
  # would read one as the answer to whatever it last pushed
  def self.broadcast_streaming(world)
    ActionCable.server.broadcast(stream_name(world.friendly_url), { streaming: world.streaming })
  end

  def subscribed
    stream_from HereChannel.stream_name(params[:world])

    # So a fresh connection knows where things stand, and what to send
    world = load_world
    transmit({ here: world.here, streaming: world.streaming })
  end

  # Pushed as often as anything likes. Every one is answered with a broadcast
  # of where the world now says you are, which is how the sender knows it
  # landed - and what everyone else is looking at.
  #
  # Anything wrong with the push goes back to whoever sent it, and to nobody
  # else, so the broadcast stays nothing but the position.
  def push(data)
    world = load_world
    outcome = world.move_here(**HereReport.new(world, data).position)
    complaint = PROBLEMS[outcome]

    transmit({ error: complaint.call(world, data) }) if complaint

    HereChannel.broadcast(world.reload)
  end

  private

  # A record of its own for every message.
  #
  # Messages on one connection are handled at the same time, and two of them
  # sharing one record would race each other reloading and writing it - which
  # is exactly the ordering the stamps are here to settle. The row lock only
  # settles what the database does; this settles what we hold in memory.
  def load_world
    World.find_by!(friendly_url: params[:world])
  end
end
