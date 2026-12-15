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

  # Alerts already passed on, by world, watch and entity. Every page watching
  # the same thing spots it in the same list and says so, and one coming and
  # going at the edge of a search would say so on every list; the first one in
  # a while is the only one that is news.
  ALERTED = ActiveSupport::Cache::MemoryStore.new(expires_in: 10.minutes)

  # However much a watch finds, it says so at most this often
  ALERT_EVERY = 1.minute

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

  # Something a page was watching for has turned up. It goes out on the
  # position's channel rather than this one, since that is the one the game
  # is always listening to.
  def alert(data)
    alert = data.slice("watch", "uuid", "title", "detail")
    return unless alert.values_at("watch", "uuid", "title").all?(&:present?)

    watch = [params[:world], alert["watch"]].join("|")
    entity = [watch, alert["uuid"]].join("|")
    return if ALERTED.exist?(entity)
    return unless ALERTED.write(watch, true, unless_exist: true, expires_in: ALERT_EVERY)

    ALERTED.write(entity, true)
    HereChannel.broadcast_alert(params[:world], alert)
  end

  private

  # A record of its own for every message, so that two lists handled at the
  # same time cannot race each other reloading and writing one shared record
  def load_world
    World.find_by!(friendly_url: params[:world])
  end
end
