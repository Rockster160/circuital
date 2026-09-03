class CoordPointsController < ApplicationController
  skip_before_action :verify_authenticity_token

  # The canvas has nowhere to show a validation error, so it gets them back as
  # JSON and reports them itself
  rescue_from ActiveRecord::RecordInvalid do |error|
    render json: { errors: error.record.errors.full_messages }, status: :unprocessable_entity
  end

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

    render json: { id: @point.id }
  end

  def point_params
    params.permit(
      :x,
      :y,
      :z,
      :pinned,
      :tags,
      :name,
      :color,
      :shape,
      :connect_to_id,
      :connect_from_id,
      :disconnect_to_id,
      :disconnect_from_id,
    )
  end
end
