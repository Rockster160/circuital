// A small SVG stand-in for a point, so a list can show the same shape the
// canvas draws rather than a generic dot.
const SIZE = 16;
const CENTER = SIZE / 2;

export default function shapeIcon(point) {
  // A point with an icon of its own is shown as that, not as a shape it is
  // not using
  if (point.icon) {
    const glyph = document.createElement("span");
    glyph.className = "point-icon";
    glyph.textContent = point.icon;
    glyph.style.color = point.color;
    if (point.pinned) {
      glyph.classList.add("pinned");
    }
    return glyph;
  }

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${SIZE} ${SIZE}`);
  svg.setAttribute("width", SIZE);
  svg.setAttribute("height", SIZE);
  svg.classList.add("shape-icon");

  svg.appendChild(shapeNode(point.shape, point.color));

  // The same ring the canvas draws around a point that is pinned on top
  if (point.pinned) {
    const ring = node("circle", { cx: CENTER, cy: CENTER, r: 7, fill: "none" });
    ring.setAttribute("stroke", "currentColor");
    ring.setAttribute("stroke-width", 1);
    svg.appendChild(ring);
  }

  return svg;
}

function shapeNode(shape, color) {
  if (shape === "square") {
    return node("rect", { x: 2.4, y: 2.4, width: 11.2, height: 11.2, fill: color });
  }
  if (shape === "triangle") {
    return node("polygon", { points: "8,2 14,13 2,13", fill: color });
  }
  if (shape === "star") {
    return node("polygon", { points: starPoints(5, 7.4, 3.7), fill: color });
  }
  return node("circle", { cx: CENTER, cy: CENTER, r: 5.6, fill: color });
}

// Matches the canvas star: five points, starting at the top
function starPoints(count, outer, inner) {
  const coords = [];
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / count;

  for (let i = 0; i < count; i++) {
    coords.push(`${CENTER + Math.cos(rot) * outer},${CENTER + Math.sin(rot) * outer}`);
    rot += step;
    coords.push(`${CENTER + Math.cos(rot) * inner},${CENTER + Math.sin(rot) * inner}`);
    rot += step;
  }

  return coords.join(" ");
}

function node(name, attrs) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", name);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
  return el;
}
