class CoordPointsController < ApplicationController
  include WorldScoped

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
    render json: point_json(find_point)
  end

  def create
    return update if point_id

    # Built before the attributes go on, so coordinates are read the way its map reads them
    @point = map.coord_points.new
    @point.assign_attributes(point_params)
    same_spot = merge? && @point.valid? && CoordPoint.on_same_spot_as(@point)

    if same_spot
      same_spot.absorb!(@point)
      @point = same_spot
    else
      @point.save!
    end

    serialize
  end

  def update
    @point = find_point

    @point.update!(point_params)

    serialize
  end

  def destroy
    @point = find_point

    @point.destroy!

    serialize
  end

  private

  def map
    @map ||= named_map
  end

  # Addressed by the world, a point can be anywhere in it
  def find_point
    scope = addressed_map ? addressed_map.coord_points : CoordPoint.where(coord_map: world.coord_maps)

    scope.find(point_id || params[:id])
  end

  def point_id
    params[:id].presence
  end

  # A point posted onto exactly the spot of another becomes part of it. The map page
  # opts out, since its undo deletes whichever point the create answered with.
  def merge?
    params[:merge].nil? || ActiveModel::Type::Boolean.new.cast(params[:merge])
  end

  def serialize
    # Whichever map the point actually belongs to, which need not be the one
    # the request was addressed to
    MapChannel.broadcast(@point.coord_map.friendly_url)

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
      :icon,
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
