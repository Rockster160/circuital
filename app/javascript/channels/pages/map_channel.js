import consumer from "channels/consumer"
import Point from "pages/coord_maps/point";
import Map from "pages/coord_maps/map";

let centered = false

const pathParts = window.location.pathname.split("/");
const coord_map_id = pathParts[pathParts.length - 1];

consumer.subscriptions.create({ channel: "MapChannel", coord_map_id: coord_map_id }, {
  connected() {
    // console.log("connected")
  },
  disconnected() {
    // console.log("disconnected")
  },
  received(data) {
    Point.setPoints(data.points)
    if (!centered) {
      Map.constrain()
      centered = true
    }
  }
});
