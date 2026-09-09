class CoordShapesController < ApplicationController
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

  def create
    @shape = map.coord_shapes.new

    @shape.update!(shape_params)

    serialize
  end

  def update
    @shape = find_shape

    @shape.update!(shape_params)

    serialize
  end

  def destroy
    @shape = find_shape

    @shape.destroy!

    serialize
  end

  private

  def map
    @map ||= named_map
  end

  def find_shape
    scope = addressed_map ? addressed_map.coord_shapes : CoordShape.where(coord_map: world.coord_maps)

    scope.find(params[:id])
  end

  def serialize
    MapChannel.broadcast(@shape.coord_map.friendly_url)

    render json: { id: @shape.id }
  end

  def shape_params
    params.permit(
      :kind,
      :name,
      :notes,
      :color,
      :opacity,
      :definition,
      :closed,
      :show_coords,
      :center_x,
      :center_y,
      :center_z,
      :radius,
      :extend_start,
      :extend_end,
    )
  end
end
