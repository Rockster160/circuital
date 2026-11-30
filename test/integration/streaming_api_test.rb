require "test_helper"

class StreamingApiTest < ActionDispatch::IntegrationTest
  include ActionCable::TestHelper

  setup do
    @world = World.create!(name: "Stream World")
    @surface = @world.coord_maps.create!(name: "Surface", axes: "xyz")
  end

  test "asking for items tells whatever is streaming, on its own" do
    stream = HereChannel.stream_name(@world.friendly_url)

    assert_broadcasts(stream, 1) do
      patch coord_map_streaming_path(@world.friendly_url), params: { item: true }, as: :json
    end

    assert_response :success
    assert_equal({ "mob" => true, "item" => true, "other" => false }, body["streaming"])
    message = JSON.parse(broadcasts(stream).last)
    assert_equal ["streaming"], message.keys, "never mistaken for a position"
    assert @world.reload.streaming[:item]
  end

  test "a map's own address changes its world" do
    patch coord_map_streaming_path(@surface.friendly_url), params: { mob: false }, as: :json

    assert_not @world.reload.streaming[:mob]
    get coord_map_streaming_path(@world.friendly_url)
    assert_equal false, body["streaming"]["mob"]
  end

  test "a world that is not there says so" do
    patch coord_map_streaming_path("atlantis"), params: { item: true }, as: :json

    assert_response :not_found
  end

  private

  def body = JSON.parse(response.body)
end
