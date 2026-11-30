# Which kinds of entity the map wants sent to it - mobs, dropped items,
# everything else. Whatever streams them is told as soon as this changes, and
# sends only those, so nothing goes either way that nobody asked for.
class StreamingController < ApplicationController
  include WorldScoped

  skip_before_action :verify_authenticity_token

  rescue_from ActiveRecord::RecordNotFound do |error|
    render json: { errors: [error.message] }, status: :not_found
  end

  def show
    render json: { streaming: world.streaming }
  end

  def update
    world.stream!(params.slice(*World::STREAMING.keys).permit!)
    HereChannel.broadcast_streaming(world)

    render json: { streaming: world.streaming }
  end
end
