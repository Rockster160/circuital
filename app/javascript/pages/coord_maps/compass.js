import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";

const RADIUS = 20;
const LABEL_REACH = 30;
const AXIS_REACH = 42;
const NEEDLE = 14;
const MARGIN = 16;

// The needle keeps its red end whichever way the map is being looked at, but
// what that end means comes from the plane - north from above, up from the side
const NORTH = "#d9534f";

export function compassCentre() {
  const map = Map.instance;
  const inset = MARGIN + AXIS_REACH + 6;

  return [map.width - inset, inset];
}

export function compassContains(sx, sy) {
  if (!Settings.get("compass")) {
    return false;
  }
  const [cx, cy] = compassCentre();

  return Math.hypot(sx - cx, sy - cy) <= AXIS_REACH;
}

// A dial in the top corner, out of the way of the toolbar and the panels. It
// turns with the map, so it always says where north actually is, and carries
// the coordinate that grows each way underneath.
export default function drawCompass() {
  if (!Settings.get("compass")) {
    return;
  }

  const map = Map.instance;
  const ctx = map.ctx;
  const colors = Settings.colors;
  const [cx, cy] = compassCentre();
  const [cos, sin] = [Math.cos(map.rotation), Math.sin(map.rotation)];
  // Somewhere on the dial, allowing for however far it has been turned
  const at = (dx, dy) => [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];

  ctx.save();

  ctx.beginPath();
  ctx.arc(cx, cy, RADIUS, 0, 2 * Math.PI);
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = colors.background;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.stroke();

  needle(ctx, at, -NEEDLE, NORTH);
  needle(ctx, at, NEEDLE, colors.axis);

  // The labels travel round the dial but stay the right way up
  ctx.fillStyle = colors.label;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ring(ctx, at, map.bearings(), LABEL_REACH, "10px Arial", 1);
  ring(ctx, at, map.axisMarks(), AXIS_REACH, "8px Arial", 0.55);

  ctx.restore();
}

function ring(ctx, at, labels, reach, font, alpha) {
  ctx.font = font;
  ctx.globalAlpha = alpha;

  ctx.fillText(labels.top, ...at(0, -reach));
  ctx.fillText(labels.bottom, ...at(0, reach));
  ctx.fillText(labels.right, ...at(reach, 0));
  ctx.fillText(labels.left, ...at(-reach, 0));

  ctx.globalAlpha = 1;
}

function needle(ctx, at, reach, color) {
  ctx.beginPath();
  ctx.moveTo(...at(0, reach));
  ctx.lineTo(...at(4.5, 0));
  ctx.lineTo(...at(-4.5, 0));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}
