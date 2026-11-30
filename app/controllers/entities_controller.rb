class EntitiesController < ApplicationController
  include WorldScoped

  skip_before_action :verify_authenticity_token

  rescue_from ActiveRecord::RecordNotFound do |error|
    render json: { errors: [error.message] }, status: :not_found
  end

  def create = update

  # The same handling as the channel, so streaming a list and posting one
  # behave alike. The list is everything visible: whatever is missing from it
  # has gone. Nothing is stored - see EntityStream.
  def update
    stream = EntityStream.new(world, pushed)
    complaint = EntityChannel::PROBLEMS[stream.outcome]

    if complaint
      return render json: { errors: [complaint.call(stream)] }, status: :unprocessable_entity
    end

    serialize(stream.payload)
  end

  def destroy
    serialize(EntityStream.nothing)
  end

  private

  def pushed
    {
      "entities" => entity_list,
      "map" => params[:map].presence || addressed_map&.name,
      "at" => params[:at],
    }
  end

  # Whatever a sender includes is kept, so the shape of an entity is theirs to
  # decide. None of it is ever assigned to a record - it is read into a list
  # and passed on - so an extra key can only ever be something to show.
  def entity_list
    return params[:entities] unless params[:entities].is_a?(Array)

    params[:entities].map { |entry| entry.respond_to?(:to_unsafe_h) ? entry.to_unsafe_h : entry }
  end

  # What goes out on the stream is exactly what the sender is answered with
  def serialize(payload)
    EntityChannel.broadcast(world, payload)

    render json: payload
  end
end
