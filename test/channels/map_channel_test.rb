require "test_helper"

class MapChannelTest < ActionCable::Channel::TestCase
  setup do
    @world = World.create!(name: "Watched")
    @first = @world.coord_maps.create!(name: "Watched", axes: "xyz")
    @second = @world.coord_maps.create!(name: "Below", axes: "xyz")
    @first.coord_points.create!(x: 1, y: 2, z: 3, name: "Up Top", color: "#fff", shape: :circle)
    stub_connection
  end

  test "subscribing by a map's own address streams that map" do
    stream = MapChannel.broadcasting_for("map_#{@second.friendly_url}")

    subscribe(coord_map_id: @second.friendly_url)

    assert subscription.confirmed?
    assert_has_stream stream
    assert_equal @second.id, sent_on(stream)["map"]["id"]
  end

  test "subscribing by a world's address streams the map it shows" do
    stream = MapChannel.broadcasting_for("map_#{@first.friendly_url}")

    subscribe(coord_map_id: @world.friendly_url)

    assert subscription.confirmed?
    assert_has_stream stream
    assert_equal @first.id, sent_on(stream)["map"]["id"]
    assert_equal ["Up Top"], sent_on(stream)["points"].map { |point| point["name"] }
  end

  test "an address that is neither is turned away rather than blowing up" do
    subscribe(coord_map_id: "no-such-thing")

    assert subscription.rejected?
  end

  private

  def sent_on(stream)
    JSON.parse(broadcasts(stream).last)
  end
end
