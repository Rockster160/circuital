class CoordShapesController < ApplicationController
  skip_before_action :verify_authenticity_token

  # The canvas has nowhere to show a validation error, so it gets them back as
  # JSON and reports them itself
  rescue_from ActiveRecord::RecordInvalid do |error|
    render json: { errors: error.record.errors.full_messages }, status: :unprocessable_entity
  end

  def create
    @shape = map.coord_shapes.new

    @shape.update!(shape_params)

    serialize
  end

  def update
    @shape = map.coord_shapes.find(params[:id])

    @shape.update!(shape_params)

    serialize
  end

  def destroy
    @shape = map.coord_shapes.find(params[:id])

    @shape.destroy!

    serialize
  end

  private

  def map
    @map ||= CoordMap.find_by!(friendly_url: params[:coord_map_id])
  end

  def serialize
    MapChannel.broadcast(map.friendly_url)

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
