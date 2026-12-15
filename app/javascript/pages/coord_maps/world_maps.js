import Map from "pages/coord_maps/map";
import Point from "pages/coord_maps/point";
import Shape from "pages/coord_maps/shape";
import Here from "pages/coord_maps/here";
import Settings from "pages/coord_maps/settings";
import Filter from "pages/coord_maps/filter";
import Hidden from "pages/coord_maps/hidden";
import Tracked from "pages/coord_maps/tracked";
import History from "pages/coord_maps/history";
import Overlay, { sameMap } from "pages/coord_maps/overlay";
import { watchMap } from "channels/pages/map_channel";

const callbacks = [];

export function onShowMap(callback) {
  callbacks.push(callback);
  return callback;
}

// Swaps the page over to another of the world's maps without leaving it. The
// address stays as it is; everything that belongs to a map - its points, its
// settings, what is laid over it - is exchanged for the other map's.
//
// The zoom and the way the map is turned come along unchanged, like every
// setting that is not about one map's own ground. Only where it looks is
// worked out: on you when the swap is you going through a portal, the same
// ground between two maps laid over each other, and anywhere else wherever
// this map was last left.
export function showMap(target, { centreOnHere = false } = {}) {
  const map = Map.instance;
  if (!target || target.id === map.id) {
    return false;
  }
  const leaving = {
    key:      map.key,
    scale:    map.scale,
    centre:   map.centre(),
    zoom:     map.zoom,
    rotation: map.rotation,
  };
  const flipping = Overlay.showing(target.friendly_url);

  Overlay.drop();
  map.retarget(target);
  Point.setPoints([]);
  Shape.setShapes([]);
  History.clear();
  Filter.restore();
  Hidden.restore();
  Tracked.restore();
  Overlay.restore();

  // Leaving a map that had this one laid over it, the two change places - the
  // one left behind goes underneath - unless what lies over this map has been
  // switched by hand here. Merely having been here before, with the view saved,
  // is not a choice.
  if (flipping && !Settings.get("overlaysChosen")) {
    Overlay.add(leaving.key);
  }

  const layered = flipping || Overlay.showing(leaving.key);
  const [h, v] = layered ? sameGround(map, leaving) : map.restoreView() ? map.centre() : [0, 0];
  map.rotation = leaving.rotation;
  Map.recenter(h, v, leaving.zoom);
  if (centreOnHere) {
    Here.centre(false);
  }
  watchMap(target.friendly_url, { viewSet: true });

  callbacks.forEach((callback) => callback(target));
  return true;
}

// The spot on this map over the one that was in the middle of the last. Only
// the ground is scaled between maps, so height seen from the side stays put.
function sameGround(map, leaving) {
  const ratio = leaving.scale / map.scale;
  const [h, v] = leaving.centre;

  return [h * ratio, map.verticalAxis === "y" ? v : v * ratio];
}

// Going through a portal takes the page with you: the map of the dimension you
// arrived in swaps in, centred on you, with whatever it lays over itself
// underneath - so in the Nether its own points are the ones drawn on top.
//
// Only a change of map does it. Swapping to another map by hand, or a position
// that keeps arriving from the one you are on, leaves the page where it is.
export function followDimension() {
  let was;

  Here.onChange((state) => {
    const now = state?.map || null;
    const previous = was;
    was = now;

    if (!previous || !now || sameMap(previous, now) || !Settings.get("followDimension")) {
      return;
    }

    const map = Map.instance;
    if (sameMap(now, map.name)) {
      return;
    }
    showMap((map.worldMaps || []).find((other) => sameMap(other.name, now)), { centreOnHere: true });
  });
}
