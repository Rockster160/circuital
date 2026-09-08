import consumer from "channels/consumer"
import Point from "pages/coord_maps/point";
import Shape from "pages/coord_maps/shape";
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
    Map.instance.adopt(data.map)
    Point.setPoints(data.points)
    Shape.setShapes(data.shapes)
    if (!centered) {
      // Come back to wherever you left the map, and only fall back to fitting
      // everything on screen the first time you open it.
      if (!Map.instance.restoreView()) {
        Map.constrain()
      }
      centered = true
    }
  }
});
