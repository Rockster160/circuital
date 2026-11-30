import Point from "pages/coord_maps/point";
import Shape from "pages/coord_maps/shape";
import History from "pages/coord_maps/history";
import Map from "pages/coord_maps/map";
import Toast from "components/toast";

const ownerOf = (point) => point.overlay?.slug || null;

// Undoing a delete re-creates the point, so it comes back with a new id and
// without whatever connections it used to have.
export function destroyPoint(id) {
  const point = Point.find(id);
  if (!point) {
    return;
  }

  History.recordDelete(point);
  point.destroy();
}

export function connectPoints(from, to) {
  if (!from || !to || from.id === to.id) {
    return;
  }
  // A line is drawn within one map, so it can only join two points on it
  if (ownerOf(from) !== ownerOf(to)) {
    Toast.error("Points on different maps can't be connected");
    return;
  }

  History.record({
    label: `connect ${from.name || "point"}`,
    undo: () => Point.patch(from.id, { disconnect_to_id: to.id }),
    redo: () => Point.patch(from.id, { connect_to_id: to.id }),
  });
  return Point.patch(from.id, { connect_to_id: to.id });
}

// outgoing says which end of the line this point is on, which decides whether
// the server has to look the line up by its start or its end.
export function disconnectPoints(point, other, outgoing = true) {
  if (!point || !other) {
    return;
  }
  const cut = outgoing ? { disconnect_to_id: other.id } : { disconnect_from_id: other.id };
  const join = outgoing ? { connect_to_id: other.id } : { connect_from_id: other.id };

  History.record({
    label: `disconnect ${point.name || "point"}`,
    undo: () => Point.patch(point.id, join),
    redo: () => Point.patch(point.id, cut),
  });
  return Point.patch(point.id, cut);
}

export function copyPoint(point) {
  if (point) {
    copyText(point.copyText());
  }
}

export function copyText(text) {
  if (!text) {
    return;
  }
  writeClipboard(text);
  Toast.info(`Copied ${text}`);
}

export function jumpToPoint(point) {
  if (!point) {
    return;
  }
  Map.panTo(point.h, point.v);
}

function writeClipboard(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return fallbackCopy(text);
}

// Clipboard access needs a secure context, which a bare LAN address is not
function fallbackCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    document.execCommand("copy");
  } catch {
    Toast.error(`Could not copy - the coordinates are ${text}`);
  }
  area.remove();
}

// Shapes come back from the server with a fresh id when they are recreated,
// so the undo entry keeps a ref rather than the id it started with.
function recreateShape(ref, attrs) {
  return Shape.post(attrs).then((data) => {
    if (data && data.id) {
      ref.id = data.id;
    }
    return data;
  });
}

export function saveShape(attrs, id) {
  if (id) {
    const prior = Shape.find(id)?.attrs();
    History.record({
      label: `edit ${attrs.name || "shape"}`,
      undo: () => Shape.patch(id, prior),
      redo: () => Shape.patch(id, attrs),
    });
    return Shape.patch(id, attrs);
  }

  const ref = {};
  History.record({
    label: `add ${attrs.name || "shape"}`,
    undo: () => Shape.remove(ref.id),
    redo: () => recreateShape(ref, attrs),
  });
  return recreateShape(ref, attrs);
}

export function destroyShape(shape) {
  if (!shape) {
    return;
  }
  const ref = { id: shape.id };
  const attrs = shape.attrs();

  History.record({
    label: `delete ${shape.name || "shape"}`,
    undo: () => recreateShape(ref, attrs),
    redo: () => Shape.remove(ref.id),
  });
  return Shape.remove(shape.id);
}
