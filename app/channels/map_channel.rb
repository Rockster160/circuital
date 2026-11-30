class MapChannel < ApplicationCable::Channel
  def self.world_json(world)
    {
      name: world.name,
      friendly_url: world.friendly_url,
      default_map_id: world.default_map&.id,
      maps: world.coord_maps.order(:id).map do |map|
        {
          id:           map.id,
          name:         map.name,
          friendly_url: map.friendly_url,
          scale:        map.scale,
          axes:         map.axes,
          settings:     map.settings,
        }
      end,
    }
  end

  def self.points_json(map)
    map.coord_points
       .includes(:line_tos, :line_froms)
       .as_json(methods: [:line_to_ids, :line_from_ids])
  end

  def self.payload(map)
    {
      map: {
        id: map.id,
        friendly_url: map.friendly_url,
        name: map.name,
        axes: map.axes,
        scale: map.scale,
        home_point_id: map.home_point_id,
        world: world_json(map.world),
        here: map.world.here,
      },
      points: points_json(map),
      shapes: map.coord_shapes.as_json,
    }
  end

  def self.broadcast(coord_map_id)
    broadcast_to("map_#{coord_map_id}", payload(CoordMap.find_by!(friendly_url: coord_map_id)))
  end

  # Subscribing by a world's address is fair enough - it means the map that
  # world shows - but the stream is always named for the map itself, which is
  # what everything broadcasting to it uses.
  def subscribed
    map = requested_map
    return reject unless map

    stream_for "map_#{map.friendly_url}"
    MapChannel.broadcast(map.friendly_url)
  end

  private

  def requested_map
    slug = params[:coord_map_id]

    CoordMap.find_by(friendly_url: slug) || World.find_by(friendly_url: slug)&.default_map
  end
end
