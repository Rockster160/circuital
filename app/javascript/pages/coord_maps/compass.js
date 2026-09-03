import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";

const RADIUS = 20;
const LABEL_REACH = 31;
const NEEDLE = 14;
const MARGIN = 20;

// The needle keeps its red end whichever way the map is being looked at, but
// what that end means comes from the plane - north from above, up from the side
const NORTH = "#d9534f";

// A dial in the top corner, out of the way of the toolbar and the panels.
export default function drawCompass() {
  if (!Settings.get("compass")) {
    return;
  }

  const map = Map.instance;
  const ctx = map.ctx;
  const colors = Settings.colors;
  const bearings = map.bearings();
  const cx = map.width - MARGIN - LABEL_REACH;
  const cy = MARGIN + LABEL_REACH;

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

  needle(ctx, cx, cy, -NEEDLE, NORTH);
  needle(ctx, cx, cy, NEEDLE, colors.axis);

  ctx.fillStyle = colors.label;
  ctx.font = "10px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(bearings.top, cx, cy - LABEL_REACH);
  ctx.fillText(bearings.bottom, cx, cy + LABEL_REACH);
  ctx.fillText(bearings.right, cx + LABEL_REACH, cy);
  ctx.fillText(bearings.left, cx - LABEL_REACH, cy);

  ctx.restore();
}

function needle(ctx, cx, cy, reach, color) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + reach);
  ctx.lineTo(cx + 4.5, cy);
  ctx.lineTo(cx - 4.5, cy);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}
