# One stream for a whole world's entities, alongside the one for the position.
#
# It is a channel of its own so that a list arriving several times a second
# does not drag the points, shapes and everything else along with it - and so
# that a page can watch one without the other.
#
# Nothing is stored on the way through. See EntityStream.
class EntityChannel < ApplicationCable::Channel
  def self.stream_name(world_id)
    "entities_#{world_id}"
  end

  PROBLEMS = {
    nothing_sent: ->(*) { "needs an `entities` list - send an empty one to clear them" },
    unnamed: ->(*) { "every entity needs a uuid" },
    unknown_map: ->(stream) { "#{stream.unknown} is not a map in #{stream.world.name}" },
  }.freeze

  def self.broadcast(world, payload)
    ActionCable.server.broadcast(stream_name(world.friendly_url), payload)
  end

  def subscribed
    stream_from EntityChannel.stream_name(params[:world])

    # Nothing is kept, so there is nothing to be caught up on. The next list
    # along says what is out there, and that is never more than a tick away.
    transmit(EntityStream.nothing)
  end

  # The whole list, every time. Anything left out of it has gone.
  #
  # It goes straight back out to everyone watching, the sender included, which
  # is how the sender knows it landed. Anything wrong with the push goes back
  # to whoever sent it and to nobody else - a push nobody could read is no
  # reason to clear everyone else's screen.
  def push(data)
    stream = EntityStream.new(load_world, data)
    complaint = PROBLEMS[stream.outcome]

    return transmit({ error: complaint.call(stream) }) if complaint

    EntityChannel.broadcast(stream.world, stream.payload)
  end

  private

  # A record of its own for every message, so that two lists handled at the
  # same time cannot race each other reloading and writing one shared record
  def load_world
    World.find_by!(friendly_url: params[:world])
  end
end
