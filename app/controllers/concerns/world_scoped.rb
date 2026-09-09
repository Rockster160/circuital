# An address under /map can name a world or one of its maps.
#
# A world is looked for first, so /map/everhaven is the whole of EverHaven and
# a `map` alongside it says which of its maps is meant. /map/everhaven-nether
# still names that one map on its own.
module WorldScoped
  extend ActiveSupport::Concern

  private

  def slug
    params[:coord_map_id].presence || params[:id].presence
  end

  # Only when the address is not a world's. A map named after its world shares
  # that address, and there the world is what was meant.
  def addressed_map
    return @addressed_map if defined?(@addressed_map)

    @addressed_map = World.exists?(friendly_url: slug) ? nil : CoordMap.find_by(friendly_url: slug)
  end

  def world
    @world ||= World.find_by(friendly_url: slug) || addressed_map&.world ||
               raise(ActiveRecord::RecordNotFound, "there is no world or map called #{slug}")
  end

  # The map meant by a `map` name, by the address itself, or the world's first
  def named_map(name = params[:map])
    return addressed_map || world.default_map if name.blank?

    world.map_named(name) ||
      raise(ActiveRecord::RecordNotFound, "#{name} is not a map in #{world.name}")
  end
end
