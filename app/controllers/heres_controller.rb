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
    outcome = world.move_here(**HereReport.new(world, reported, on: addressed_map).position)

    if outcome == :nowhere
      return render json: { errors: ["needs a position, as coords or x/y/z"] },
                    status: :unprocessable_entity
    end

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

  # What the sender actually sent, and nothing Rails added to it - everything
  # here that is not the position itself is kept and shown as metadata
  def reported
    request.request_parameters.merge(request.query_parameters)
  end

  def serialize
    world.reload
    HereChannel.broadcast(world)

    render json: { here: world.here }
  end
end
