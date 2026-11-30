import consumer from "channels/consumer"
import Point from "pages/coord_maps/point";
import Shape from "pages/coord_maps/shape";
import Map from "pages/coord_maps/map";
import Here from "pages/coord_maps/here";
// The position and whatever is moving around ride on channels of their own,
// which this page needs open too
import "channels/pages/here_channel";
import "channels/pages/entity_channel";

let subscription = null
let viewChosen = false

// Listens to whichever of the world's maps the page is showing. Swapping to
// another drops the last one, and the first message from the new one sets the
// view - unless the swap has already decided where to look.
export function watchMap(key, { viewSet = false } = {}) {
  subscription?.unsubscribe()
  viewChosen = viewSet

  subscription = consumer.subscriptions.create({ channel: "MapChannel", coord_map_id: key }, {
    received(data) {
      // Still in flight from a map the page has since moved off
      if (data.map && data.map.id !== Map.instance.id) {
        return
      }

      Map.instance.adopt(data.map)
      Here.adopt(data.map && data.map.here)
      Point.setPoints(data.points)
      Shape.setShapes(data.shapes)
      if (!viewChosen) {
        // Come back to wherever you left the map, and only fall back to
        // fitting everything on screen the first time you open it.
        if (!Map.instance.restoreView()) {
          Map.constrain()
        }
        viewChosen = true
      }
    }
  });
}

// The map itself, not whatever the page was addressed by - /map/everhaven is a
// world, and the map it shows is called something else. The list of maps is
// under /map too, and has no map to watch.
const canvas = document.getElementById("coord-map")
if (canvas) {
  watchMap(canvas.dataset.map)
}
