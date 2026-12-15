require "test_helper"

class RemindersApiTest < ActionDispatch::IntegrationTest
  include ActionCable::TestHelper

  setup do
    @world = World.create!(name: "Remind World")
    @surface = @world.coord_maps.create!(name: "Surface", axes: "xyz")
    @stream = HereChannel.stream_name(@world.friendly_url)
  end

  test "adding one tells the game and every page, on its own" do
    assert_broadcasts(@stream, 1) do
      post coord_map_reminders_path(@world.friendly_url),
           params: { reminder: { search: " player:alchemiblu ", message: "Run /allowall!" } },
           as: :json
    end

    assert_response :created
    message = JSON.parse(broadcasts(@stream).last)
    assert_equal ["reminders"], message.keys, "never mistaken for a position"
    assert_equal [{ "search" => "player:alchemiblu", "message" => "Run /allowall!" }],
                 message["reminders"].map { |reminder| reminder.slice("search", "message") }
  end

  test "a map's own address adds to its world" do
    post coord_map_reminders_path(@surface.friendly_url),
         params: { reminder: { search: "slime ~y<10", message: "Catch Slimes!" } },
         as: :json

    assert_equal ["slime ~y<10"], @world.reminders.pluck(:search)
  end

  test "a search that only leaves things out is turned away" do
    assert_no_broadcasts(@stream) do
      post coord_map_reminders_path(@world.friendly_url),
           params: { reminder: { search: "!zombie, !creeper", message: "Hm" } },
           as: :json
    end

    assert_response :unprocessable_entity
    assert_match "what to look for", body["errors"].join
    assert_empty @world.reminders
  end

  test "taking one away tells everyone, and twice is no error" do
    reminder = @world.reminders.create!(search: "slime", message: "Catch Slimes!")

    assert_broadcasts(@stream, 2) do
      delete coord_map_reminder_path(@world.friendly_url, reminder)
      delete coord_map_reminder_path(@world.friendly_url, reminder)
    end

    assert_response :success
    assert_empty body["reminders"]
    assert_not Reminder.exists?(reminder.id)
  end

  test "listing gives them oldest first" do
    @world.reminders.create!(search: "slime", message: "First")
    @world.reminders.create!(search: "player:bob", message: "Second")

    get coord_map_reminders_path(@world.friendly_url)

    assert_equal ["First", "Second"], body["reminders"].map { |reminder| reminder["message"] }
  end

  private

  def body = JSON.parse(response.body)
end
