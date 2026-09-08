class CoordPointsController < ApplicationController
  skip_before_action :verify_authenticity_token

  # The canvas has nowhere to show a validation error, so it gets them back as
  # JSON and reports them itself
  rescue_from ActiveRecord::RecordInvalid do |error|
    render json: { errors: error.record.errors.full_messages }, status: :unprocessable_entity
  end

  rescue_from ActiveRecord::RecordNotFound do |error|
    render json: { errors: [error.message] }, status: :not_found
  end

  def index
    render json: { points: MapChannel.points_json(map) }
  end

  def show
    render json: point_json(map.coord_points.find(params[:id]))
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

    render json: point_json(@point)
  end

  def point_json(point)
    point.as_json(methods: [:line_to_ids, :line_from_ids])
  end

  def point_params
    permitted = params.permit(
      :coords,
      :x,
      :y,
      :z,
      :pinned,
      :tags,
      :name,
      :notes,
      :home,
      :color,
      :shape,
      :connect_to_id,
      :connect_from_id,
      :disconnect_to_id,
      :disconnect_from_id,
    )

    # Tags are a comma separated string from the form, but a list is the
    # obvious thing to send from anywhere else
    permitted[:tags] = params[:tags].map(&:to_s) if params[:tags].is_a?(Array)

    permitted
  end
end
