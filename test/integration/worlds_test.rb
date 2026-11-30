require "test_helper"

class WorldsTest < ActionDispatch::IntegrationTest
  test "a new world opens on its Overworld with the Nether and End beside it" do
    post worlds_path, params: { world: { name: "New Haven" } }

    world = World.find_by!(name: "New Haven")
    assert_redirected_to "/map/new-haven"
    assert_equal ["Overworld", "Nether", "End"], world.coord_maps.order(:id).pluck(:name)

    follow_redirect!
    assert_response :success
  end

  test "the mod can make a world over JSON, and asking again gets the same one" do
    post worlds_path, params: { world: { name: "Cookie Run" } }, as: :json

    assert_response :success
    reply = JSON.parse(response.body)
    assert_equal "http://www.example.com/map/cookie-run", reply["url"]
    assert_equal ["Overworld", "Nether", "End"], reply["maps"].pluck("name")

    assert_no_difference(["World.count", "CoordMap.count"]) {
      post worlds_path, params: { world: { name: "cookie run" } }, as: :json
    }
    assert_equal "http://www.example.com/map/cookie-run", JSON.parse(response.body)["url"]
  end

  test "a world with no name is not made" do
    assert_no_difference(["World.count", "CoordMap.count"]) {
      post worlds_path, params: { world: { name: "" } }
    }

    assert_response :unprocessable_entity
  end
end
