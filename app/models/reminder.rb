# Something to say once in game, the next time a search finds something in the
# world. The search is the map's entity search, plus "player:alchemiblu" for
# someone being on anywhere. Whatever is in the world - the game - does the
# looking, and takes the reminder away once it has said it.
# == Schema Information
#
# Table name: reminders
#
#  id         :bigint           not null, primary key
#  message    :text             not null
#  search     :text             not null
#  created_at :datetime         not null
#  updated_at :datetime         not null
#  world_id   :bigint           not null
#
# Indexes
#
#  index_reminders_on_world_id  (world_id)
#
# Foreign Keys
#
#  fk_rails_...  (world_id => worlds.id) ON DELETE => cascade
#
class Reminder < ApplicationRecord
  MAX_SEARCH = 200
  MAX_MESSAGE = 200

  belongs_to :world

  normalizes :search, with: ->(text) { text.strip }
  normalizes :message, with: ->(text) { text.strip }

  validates :search, presence: true, length: { maximum: MAX_SEARCH }
  validates :message, presence: true, length: { maximum: MAX_MESSAGE }
  validate :looks_for_something

  scope :oldest_first, -> { order(:created_at, :id) }

  def as_json(*)
    {
      id:      id,
      search:  search,
      message: message,
    }
  end

  private

  # A search of nothing but "!" parts only says what to leave out, which as a
  # reminder would go off for anything at all the moment it was set
  def looks_for_something
    return if search.blank?

    parts = search.split(",").map(&:strip).reject(&:empty?)
    return if parts.any? { |part| !part.start_with?("!") }

    errors.add(
      :search,
      "has to say what to look for, like player:alchemiblu or slime ~y<10, not only what to leave out",
    )
  end
end
