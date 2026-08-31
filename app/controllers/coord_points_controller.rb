class CoordPointsController < ApplicationController
  skip_before_action :verify_authenticity_token

  def create
    @point = point_id ? map.coord_points.find(point_id) : map.coord_points.new

    @point.update!(point_params)

    serialize
  end

  def update
    @point = map.coord_points.find(point_id)

    @point.update!(point_params)

    serialize
  end

  def destroy
    @point = map.coord_points.find(point_id)

    @point.destroy!

    serialize
  end

  private

  def map
    @map ||= CoordMap.find_by!(friendly_url: params[:coord_map_id])
  end

  def point_id
    params[:id].presence
  end

  def serialize
    MapChannel.broadcast(map.friendly_url)

    render json: {}
  end

  def point_params
    params.permit(
      :x,
      :z,
      :name,
      :color,
      :shape,
      :connect_to_id,
      :connect_from_id,
      :disconnect_to_id,
    )
  end
end
