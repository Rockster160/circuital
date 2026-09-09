import consumer from "channels/consumer"
import Point from "pages/coord_maps/point";
import Shape from "pages/coord_maps/shape";
import Map from "pages/coord_maps/map";
import Here from "pages/coord_maps/here";
// The position rides on its own channel, which this page needs open too
import "channels/pages/here_channel";

let centered = false

// The map itself, not whatever the page was addressed by - /map/everhaven is a
// world, and the map it shows is called something else
const coord_map_id = document.getElementById("coord-map").dataset.map;

consumer.subscriptions.create({ channel: "MapChannel", coord_map_id: coord_map_id }, {
  connected() {
    // console.log("connected")
  },
  disconnected() {
    // console.log("disconnected")
  },
  received(data) {
    Map.instance.adopt(data.map)
    Here.adopt(data.map && data.map.here)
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
