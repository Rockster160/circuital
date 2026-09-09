import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";
import Overlay from "pages/coord_maps/overlay";

// Names are compared however they were written
const sameMap = (a, b) =>
  !!a && !!b && String(a).toLowerCase().replace(/\W+/g, "-") === String(b).toLowerCase().replace(/\W+/g, "-");

// Where you are right now, and which way you are looking.
//
// Whatever the server was last told, arriving over the same channel as the
// points. Nothing here is saved on this side - post a new position and every
// browser looking at the map moves at once.
export default class Here {
  static state = null;
  static #callbacks = [];
  static #sender = null;

  static adopt(here) {
    // Kept whichever of the world's maps it is on. Whether it can be shown
    // here depends on that being this map, or one laid over it.
    Here.state = here || null;
    Here.follow();
    Here.keepInView();
    Here.#callbacks.forEach((callback) => callback(Here.state));
  }

  // The socket, once it is open, so anything on the page can stream a position
  static connect(sender) {
    Here.#sender = sender;
  }

  // Stamped on the way out, so that two pushes handled out of order still
  // leave you at the newer one rather than wherever the last one to arrive was
  static push(position) {
    if (!Here.#sender) {
      return null;
    }
    return Here.#sender({ at: Date.now(), ...position });
  }

  // There is a position somewhere in the world
  static get known() {
    return Here.state !== null;
  }

  // ...and it is on a map this one can show it on
  static get active() {
    return Here.state !== null && Here.factor !== null;
  }

  static get onThisMap() {
    return Here.known && sameMap(Here.state.map, Map.instance?.name);
  }

  // The overlaid map you are on, if you are on one
  static get overlaid() {
    if (!Here.known) {
      return null;
    }
    return Overlay.entries.find((entry) => sameMap(Here.state.map, entry.name)) || null;
  }

  // What the position has to be scaled by to land on this map
  static get factor() {
    if (Here.onThisMap) {
      return 1;
    }
    return Here.overlaid?.factor ?? null;
  }

  static onChange(callback) {
    Here.#callbacks.push(callback);
    return callback;
  }

  // How long ago the position was set, in seconds. The stamp is unix
  // milliseconds, from the same clock that is reading it back.
  static get age() {
    if (!Here.state?.at) {
      return null;
    }
    return Math.max(0, (Date.now() - Here.state.at) / 1000);
  }

  // Where it lands in the plane on screen, if it has anything to say about it.
  // A position on a map laid over this one is scaled the same way that map's
  // points are - the ground, never the height.
  static plane() {
    const map = Map.instance;
    const factor = Here.factor;
    if (!Here.known || factor === null) {
      return null;
    }
    const h = Here.state[map.horizontalAxis];
    const v = Here.state[map.verticalAxis];
    if (h == null || v == null) {
      return null;
    }
    const scaled = (axis, value) => (axis === "y" ? value : value * factor);

    return [scaled(map.horizontalAxis, h), scaled(map.verticalAxis, v)];
  }

  // Which way a yaw points. Bearings are measured from south turning towards
  // west, the way the game writes them: 0 south, 90 west, 180 north, -90 east.
  static heading() {
    const yaw = Here.state?.yaw;
    if (yaw === null || yaw === undefined) {
      return null;
    }
    const radians = (yaw * Math.PI) / 180;
    // Rounded so a right angle comes out as a clean 1 or 0 rather than a
    // speck of float dust, which would read as "facing very slightly east"
    const clean = (value) => Math.round(value * 1e10) / 1e10 + 0;

    return { x: clean(-Math.sin(radians)), y: 0, z: clean(Math.cos(radians)) };
  }

  // The way you are looking, flattened into the plane on screen
  static planeFacing() {
    const map = Map.instance;
    const heading = Here.heading();
    if (!heading) {
      return null;
    }

    const dh = heading[map.horizontalAxis] || 0;
    const dv = (heading[map.verticalAxis] || 0) * map.verticalSign;

    // Looking straight along the axis you are looking down: nothing to point
    return dh === 0 && dv === 0 ? null : [dh, dv];
  }

  // Which way the arrow points on screen, before the view itself is turned
  static flatAngle() {
    const facing = Here.planeFacing();

    return facing ? Math.atan2(facing[1], facing[0]) : null;
  }

  // Turn the whole map so the way you are looking runs up the screen
  static follow() {
    if (!Settings.get("followHere") || !Map.instance) {
      return false;
    }
    const angle = Here.flatAngle();
    if (angle === null) {
      return false;
    }

    Map.instance.setRotation(-Math.PI / 2 - angle);
    return true;
  }

  // Keep the map centred on you as you move, until the map is dragged by hand
  static keepInView() {
    if (!Settings.get("followHerePan")) {
      return false;
    }
    return Here.centre(false);
  }

  // Pick it back up: centre on the position and follow it again
  static centre(turnOn = true) {
    const place = Here.plane();
    if (!place || !Map.instance) {
      return false;
    }
    if (turnOn) {
      Settings.set("followHerePan", true);
    }

    Map.recenter(place[0], place[1], Map.instance.zoom);
    return true;
  }

  // Whether a spot on the canvas is on the marker
  static contains(sx, sy) {
    const place = Here.plane();
    if (!place || !Map.instance) {
      return false;
    }
    const [x, y] = Map.instance.screen(place[0], place[1]);

    return Math.hypot(sx - x, sy - y) <= 14;
  }

  // Measured on this map, so a position on an overlaid one is scaled first
  static groundDistanceTo(point) {
    const factor = Here.factor ?? 1;
    const axes = Map.instance.axes === "xy" ? ["x", "y"] : ["x", "z"];

    return Math.hypot(
      ...axes.map((axis) => {
        const mine = (Here.state[axis] || 0) * (axis === "y" ? 1 : factor);
        return mine - (point[axis] || 0);
      }),
    );
  }

  // Its own coordinates, on whatever map it is actually on
  static coordsText() {
    if (!Here.state) {
      return "";
    }
    const map = Map.instance;
    const parts = map.hasElevation
      ? [Here.state.x, Here.state.y, Here.state.z]
      : [Here.state.x, Here.state[map.verticalAxis]];

    return parts.map((part) => (part == null ? "~" : Math.round(part))).join(" ");
  }

  // Drawn over the top of everything on the map, and punched out of it, so
  // that a point standing in the same spot cannot show through the middle and
  // make the marker look like it is underneath.
  //
  // Its colours come from the theme rather than being picked, so it reads as
  // the cursor it is rather than competing with the colours of actual places.
  static draw() {
    const map = Map.instance;
    const place = Here.plane();
    if (!place) {
      return;
    }

    const ctx = map.ctx;
    const colors = Settings.colors;
    const [x, y] = [map.fx(place[0]), map.fv(place[1])];
    const angle = Here.flatAngle();
    const elsewhere = !Here.onThisMap;

    ctx.save();

    // Faded when you are really on a map laid over this one, and its ring
    // dashed, the same way that map's own points are drawn
    if (elsewhere) {
      ctx.globalAlpha = 0.5;
    }

    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 2 * Math.PI);
    ctx.fillStyle = colors.background;
    ctx.fill();
    ctx.strokeStyle = colors.label;
    ctx.lineWidth = 2;
    if (elsewhere) {
      ctx.setLineDash([3, 3]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = colors.label;

    if (angle === null) {
      // Nothing to point: looking straight along the axis you are looking down
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(7, 7);
      ctx.lineTo(7, -7);
      ctx.closePath();
      // Outlined in the background, so the arrow stays legible over anything
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    }

    ctx.restore();
  }

  // Centre on it the way clicking a point in the list does
  static jump() {
    const place = Here.plane();
    if (!place) {
      return false;
    }

    Map.panTo(place[0], place[1]);
    return true;
  }
}
