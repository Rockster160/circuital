class MapChannel < ApplicationCable::Channel
  def self.broadcast(coord_map_id)
    broadcast_to("map_#{coord_map_id}", {
      points: CoordMap.find_by!(friendly_url: coord_map_id).coord_points.includes(:line_tos).as_json(methods: :line_to_ids),
    })
  end

  def subscribed
    stream_for "map_#{params[:coord_map_id]}"
    MapChannel.broadcast(params[:coord_map_id])
  end
end
