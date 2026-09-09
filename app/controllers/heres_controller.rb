class HeresController < ApplicationController
  include WorldScoped

  skip_before_action :verify_authenticity_token

  rescue_from ActiveRecord::RecordNotFound do |error|
    render json: { errors: [error.message] }, status: :not_found
  end

  def create = update

  # Overwritten as often as anything cares to post it. The same handling as
  # the channel, so pushing over HTTP and streaming behave alike.
  def update
    x, y, z = position

    if x.nil?
      return render json: { errors: ["needs a position, as coords or x/y/z"] },
                    status: :unprocessable_entity
    end

    outcome = world.move_here(
      x: x, y: y, z: z,
      yaw: params[:yaw].presence&.to_f,
      map: params[:map].presence || addressed_map&.name,
      at: World.parse_time(params[:at]),
    )

    if outcome == :unknown_map
      return render json: { errors: ["#{params[:map]} is not a map in #{world.name}"] },
                    status: :unprocessable_entity
    end

    serialize
  end

  def destroy
    world.update!(here: {})

    serialize
  end

  private

  def position
    axes = (addressed_map || world.default_map)&.axes || "xyz"
    parsed = Coordinates.parse(params[:coords], axes: axes) if params[:coords].present?
    return parsed if parsed

    [:x, :y, :z].map { |axis| params[axis].presence&.to_f }
  end

  def serialize
    world.reload
    HereChannel.broadcast(world)

    render json: { here: world.here }
  end
end
