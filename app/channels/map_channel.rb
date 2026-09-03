class MapChannel < ApplicationCable::Channel
  def self.payload(map)
    {
      map: {
        friendly_url: map.friendly_url,
        name: map.name,
        axes: map.axes,
        dimension: map.dimension,
        scale: map.overworld_scale,
      },
      points: map.coord_points.includes(:line_tos, :line_froms)
                 .as_json(methods: [:line_to_ids, :line_from_ids]),
      shapes: map.coord_shapes.as_json,
    }
  end

  def self.broadcast(coord_map_id)
    broadcast_to("map_#{coord_map_id}", payload(CoordMap.find_by!(friendly_url: coord_map_id)))
  end

  def subscribed
    stream_for "map_#{params[:coord_map_id]}"
    MapChannel.broadcast(params[:coord_map_id])
  end
end
