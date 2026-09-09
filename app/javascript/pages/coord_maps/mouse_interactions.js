import Point from "pages/coord_maps/point";
import Mouse from "pages/coord_maps/mouse";
import History from "pages/coord_maps/history";
import Toast from "components/toast";
import { connectPoints, disconnectPoints } from "pages/coord_maps/actions";
import { compassContains } from "pages/coord_maps/compass";
import Settings from "pages/coord_maps/settings";
import Here from "pages/coord_maps/here";

let map = null;
let mouse = null;

export function addMapListeners(newMap) {
  map = newMap;

  map.canvas.addEventListener(
    "wheel",
    (evt) => {
      evt.preventDefault();

      // Scale off how far the wheel actually turned, so a trackpad nudge is a
      // nudge and a mouse notch is a notch - then hold the cursor in place.
      const { sx, sy } = map.pointer(evt);
      const factor = Math.exp(-evt.deltaY * 0.002);
      map.zoomAt(sx, sy, factor);
    },
    { passive: false },
  );

  map.canvas.onmouseup = (evt) => {
    map.dragging = false;
    map.turning = null;
  };
  map.canvas.onmouseleave = (evt) => {
    map.dragging = false;
    map.hoverX = null;
    map.hoverY = null;
  };
  map.canvas.onmousemove = (evt) => {
    const { sx, sy } = map.pointer(evt);
    map.hoverX = sx;
    map.hoverY = sy;

    // Turning is measured by how far round the cursor has swept, so that the
    // map follows the hand rather than the distance dragged
    if (map.turning) {
      const canvas = map.canvasPointer(evt);
      map.setRotation(
        map.turning.from + map.angleTo(canvas.sx, canvas.sy) - map.turning.grabbed,
      );
      return;
    }

    if (!map.dragging) {
      return;
    }

    // Taking the map somewhere yourself means you no longer want it following
    if (Settings.get("followHerePan")) {
      Settings.set("followHerePan", false);
      Toast.info("No longer following where you are - click the marker to pick it back up");
    }

    // A drag is felt in canvas directions, which are not the map's own once it
    // has been turned
    const [dx, dy] = map.unrotateDelta(evt.movementX, evt.movementY);
    map.x = map.x - dx * map.invZoom;
    map.y = map.y - dy * map.invZoom;
    map.persistView();
  };
}

// Disable normal right click
window.oncontextmenu = function (evt) {
  evt.preventDefault();
};

document.addEventListener("mousedown", (evt) => {
  if (!map || !map.canvas.contains(evt.target)) {
    return;
  }

  if (evt.metaKey && evt.button === 0) {
    const canvas = map.canvasPointer(evt);

    // Cmd clicking the rose puts north back up
    if (compassContains(canvas.sx, canvas.sy)) {
      map.setRotation(0);
      Toast.info("North is up again");
      return;
    }

    // Turning it yourself means you no longer want it turning itself
    if (Settings.get("followHere")) {
      Settings.set("followHere", false);
      Toast.info("No longer following the way you are facing");
    }

    map.turning = { from: map.rotation, grabbed: map.angleTo(canvas.sx, canvas.sy) };
    return;
  }

  mouse = new Mouse(evt, map);
  map.mouse = mouse;

  // Clicking where you are picks the map up again and follows along
  if (mouse.left && !map.measuring) {
    const canvas = map.canvasPointer(evt);
    if (Here.contains(canvas.sx, canvas.sy)) {
      Here.centre();
      Toast.info("Following where you are again");
      map.mouse = null;
      mouse = null;
      return;
    }
  }

  // The tape measure takes over the left button while it is armed
  if (map.measuring && mouse.left) {
    map.measure = { from: { h: mouse.h, v: mouse.v }, to: { h: mouse.h, v: mouse.v } };
    return;
  }

  const point = Point.at(mouse.h, mouse.v);
  mouse.point = point; // Might be null

  if (!point) {
    return (map.dragging = mouse.left && !mouse.alt);
  }

  // Remember where the point started so an accidental drag can be undone
  mouse.origin = { id: point.id, x: point.x, y: point.y, z: point.z };

  // Set mouse coords so dragged line is centered on point
  mouse.h = point.h;
  mouse.v = point.v;
});

document.addEventListener("mouseup", (evt) => {
  if (map) {
    map.turning = null;
  }
  if (!mouse) {
    return;
  }

  if (map.measuring && mouse.left) {
    map.mouse = null;
    mouse = null;
    return;
  }

  if (mouse.left) {
    if (mouse.dragging) {
      if (mouse.point) {
        recordMove(mouse.point, mouse.origin);
        mouse.point.save();
      } else {
        // Released after dragging, but did not start on a point
      }
    } else if (mouse.point) {
      // Regular left click
      Point.edit(mouse.point);
    } else if (mouse.alt) {
      // Alt clicking empty space aims at whatever connection runs through it
      deleteLineAt(mouse.h, mouse.v);
    }
  } else if (mouse.right) {
    if (mouse.dragging) {
      const { h, v } = map.worldAt(evt);
      if (mouse.point) {
        // Right mouse released after dragging a point
        const nextPoint = Point.at(h, v);
        if (nextPoint) {
          // Released ON a point
          connectPoints(mouse.point, nextPoint);
        } else {
          // Released NOT on a point
          Point.create({
            ...mouse.point.toJson(),
            id: null,
            h,
            v,
            name: null,
            connect_from_id: mouse.point.id,
          });
        }
      } else {
        // Right mouse released after dragging without a point
        console.log(
          "[ERROR] Still no point - should have created a point on drag start",
        );
      }
    } else {
      // Regular right click
      Point.new({ h: mouse.h, v: mouse.v });
    }
  }

  map.mouse = null;
  mouse = null;
});

document.addEventListener("mousemove", (evt) => {
  if (!mouse) {
    return;
  }
  mouse.dragging = true;

  if (map.measuring && mouse.left && map.measure) {
    const { h, v } = map.worldAt(evt);
    map.measure.to = { h, v };
    return;
  }

  if (mouse?.left && mouse.point) {
    // Dragging point to new location
    const { h, v } = map.worldAt(evt);
    mouse.point.h = Math.round(h);
    mouse.point.v = Math.round(v);
  }
  if (mouse?.right && !mouse.point) {
    // Create new default point and draw line to it
    mouse.point = Point.create({
      h: Math.round(mouse.h),
      v: Math.round(mouse.v),
    });
    mouse.h = mouse.point.h;
    mouse.v = mouse.point.v;
  }
});

function recordMove(point, origin) {
  if (!origin || (origin.x === point.x && origin.y === point.y && origin.z === point.z)) {
    return;
  }
  const moved = { x: point.x, y: point.y, z: point.z };

  History.record({
    label: `move ${point.name || "point"}`,
    undo: () => Point.patch(origin.id, { x: origin.x, y: origin.y, z: origin.z }),
    redo: () => Point.patch(origin.id, moved),
  });
}

function deleteLineAt(h, v) {
  const line = Point.lineAt(h, v);
  if (!line) {
    return;
  }

  disconnectPoints(line.from, line.to);
  Toast.info(`Disconnected ${line.from.name || "point"} from ${line.to.name || "point"}`);
}
