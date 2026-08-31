import Point from "pages/coord_maps/point";
import Mouse from "pages/coord_maps/mouse";
import History from "pages/coord_maps/history";

let map = null;
let mouse = null;

export function addMapListeners(newMap) {
  map = newMap;
  map.canvas.addEventListener("wheel", (evt) => {
    let zoomIn = evt.deltaY < 0;
    map.zoom = map.zoom * (zoomIn ? 1.1 : 0.9);
  });
  map.canvas.onmouseup = (evt) => (map.dragging = false);
  map.canvas.onmouseleave = (evt) => (map.dragging = false);
  map.canvas.onmousemove = (evt) => {
    map.hoverX = evt.clientX;
    map.hoverY = evt.clientY;

    if (!map.dragging) {
      return;
    }

    map.x = map.x - evt.movementX * map.invZoom;
    map.y = map.y - evt.movementY * map.invZoom;
  };
}

// Disable normal right click
window.oncontextmenu = function (evt) {
  evt.preventDefault();
};

document.addEventListener("mousedown", (evt) => {
  mouse = new Mouse(evt, map);
  map.mouse = mouse;

  const point = Point.at(mouse.x, mouse.z);
  mouse.point = point; // Might be null

  if (!point) {
    return (map.dragging = mouse.left);
  }

  // Remember where the point started so an accidental drag can be undone
  mouse.origin = { id: point.id, x: point.x, z: point.z };

  // Set mouse coords so dragged line is centered on point
  mouse.x = point.x;
  mouse.z = point.z;
});

document.addEventListener("mouseup", (evt) => {
  if (!mouse) {
    return;
  }

  if (mouse.left) {
    if (mouse.dragging) {
      if (mouse.point) {
        const origin = mouse.origin;
        if (origin && (origin.x !== mouse.point.x || origin.z !== mouse.point.z)) {
          History.record({
            label: `move ${mouse.point.name || "point"}`,
            undo: () => Point.patch(origin.id, { x: origin.x, z: origin.z }),
          });
        }
        mouse.point.save();
      } else {
        // Released after dragging, but did not start on a point
      }
    } else {
      // Regular left click
      if (mouse.point) {
        Point.edit(mouse.point);
      }
    }
  } else if (mouse.right) {
    if (mouse.dragging) {
      const [x, z] = [map.absX(evt.clientX), map.absZ(evt.clientY)];
      if (mouse.point) {
        // Right mouse released after dragging a point
        const nextPoint = Point.at(x, z);
        if (nextPoint) {
          // Released ON a point
          const from = mouse.point.id;
          History.record({
            label: "connect",
            undo: () => Point.patch(from, { disconnect_to_id: nextPoint.id }),
          });
          mouse.point.save({ connect_to_id: nextPoint.id });
        } else {
          // Released NOT on a point
          Point.create({
            ...mouse.point.toJson(),
            id: null,
            x,
            z,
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
      Point.new({ x: mouse.x, z: mouse.z });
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

  if (mouse?.left && mouse.point) {
    // Dragging point to new location
    mouse.point.x = Math.round(map.absX(evt.clientX));
    mouse.point.z = Math.round(map.absZ(evt.clientY));
  }
  if (mouse?.right && !mouse.point) {
    // Create new default point and draw line to it
    mouse.point = Point.create({
      x: Math.round(mouse.x),
      z: Math.round(mouse.z),
    });
    mouse.x = mouse.point.x;
    mouse.z = mouse.point.z;
  }
});
