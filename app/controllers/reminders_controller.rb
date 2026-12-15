# Reminders for a world, set from its map or from the game. Whatever is
# connected to the world - every page and the game - hears about each change,
# so the game always knows what to look for.
class RemindersController < ApplicationController
  include WorldScoped

  skip_before_action :verify_authenticity_token

  rescue_from ActiveRecord::RecordInvalid do |error|
    render json: { errors: error.record.errors.full_messages }, status: :unprocessable_entity
  end

  rescue_from ActiveRecord::RecordNotFound do |error|
    render json: { errors: [error.message] }, status: :not_found
  end

  def index
    render json: { reminders: HereChannel.reminders_of(world) }
  end

  def create
    reminder = world.reminders.create!(reminder_params)
    HereChannel.broadcast_reminders(world)

    render json: { reminder:, reminders: HereChannel.reminders_of(world) }, status: :created
  end

  # Also how the game says one has been said. Gone already is as good as done,
  # since two pages, or a page and the game, can take the same one away.
  def destroy
    world.reminders.find_by(id: params[:id])&.destroy!
    HereChannel.broadcast_reminders(world)

    render json: { reminders: HereChannel.reminders_of(world) }
  end

  private

  def reminder_params
    params.expect(reminder: [:search, :message])
  end
end
