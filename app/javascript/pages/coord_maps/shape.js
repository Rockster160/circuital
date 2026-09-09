import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";
import Labels from "pages/coord_maps/labels";
import Hidden from "pages/coord_maps/hidden";
import Toast from "components/toast";
import fetchJson from "components/fetchJson";

const AXIS_INDEX = { x: 0, y: 1, z: 2 };
const LABEL_FONT = "12px Arial";

// An area, a circle or a line drawn underneath everything else on the map.
//
// The server has already turned whatever the author typed into a geometry, so
// all this has to do is decide where those coordinates land in the plane
// currently being looked at.
export default class Shape {
  static shapes = [];
  static #callbacks = [];

  constructor(attrs) {
    this.map = Map.instance;

    this.id = attrs.id;
    this.kind = attrs.kind || "polygon";
    this.name = attrs.name || "";
    this.notes = attrs.notes || "";
    this.color = attrs.color || "#4488ff";
    this.opacity = attrs.opacity === undefined ? 20 : attrs.opacity;
    this.definition = attrs.definition || "";
    this.geometry = attrs.geometry || null;
    this.closed = attrs.closed === undefined ? true : !!attrs.closed;
    this.show_coords = !!attrs.show_coords;
    this.center_x = attrs.center_x;
    this.center_y = attrs.center_y;
    this.center_z = attrs.center_z;
    this.radius = attrs.radius;
    this.extend_start = !!attrs.extend_start;
    this.extend_end = !!attrs.extend_end;
  }

  static setShapes(shapes) {
    Shape.shapes = (shapes || []).map((attrs) => new Shape(attrs));
    Shape.#callbacks.forEach((callback) => callback(Shape.shapes));
    return Shape.shapes;
  }

  static find(id) {
    return Shape.shapes.find((shape) => shape.id === Number(id));
  }

  static onChange(callback) {
    Shape.#callbacks.push(callback);
    return callback;
  }

  static endpoint(id) {
    const base = Map.instance.shapesUrl;
    return id ? `${base}/${id}` : base;
  }

  static request(url, opts, description) {
    return fetchJson(url, opts).catch((error) => {
      console.error(`[ERROR] Failed to ${description}:`, error);
      Toast.error(`Could not ${description}. ${error.message}`);
      throw error;
    });
  }

  static post(attrs) {
    return Shape.request(Shape.endpoint(), { method: "POST", body: attrs }, "save that shape");
  }

  static patch(id, attrs) {
    return Shape.request(Shape.endpoint(id), { method: "PATCH", body: attrs }, "save that shape");
  }

  static remove(id) {
    return Shape.request(Shape.endpoint(id), { method: "DELETE" }, "delete that shape");
  }

  // Always first, so everything else on the map sits on top. The names go in
  // with everything else's, but behind the points: a point's name is the only
  // way to tell what it is, whereas an area is already outlined on the map and
  // its name can shuffle along to a clear line.
  static draw() {
    const shown = Shape.shapes.filter((shape) => !Hidden.shape(shape.id));

    shown.forEach((shape) => shape.draw());

    shown.forEach((shape) => {
      const box = shape.labelBox(Map.instance.ctx);
      if (box) {
        Labels.add({
          priority: 4000,
          box,
          // The middle of an area is roomy, so its name can step aside a line
          // or two rather than give up its place to a point standing there
          offsets: [[0, 0], [0, -18], [0, 18], [0, -36], [0, 36]],
          draw: (spot) => shape.drawLabel(spot),
        });
      }
    });
  }

  attrs() {
    return {
      kind: this.kind,
      name: this.name,
      notes: this.notes,
      color: this.color,
      opacity: this.opacity,
      definition: this.definition,
      closed: this.closed,
      show_coords: this.show_coords,
      center_x: this.center_x,
      center_y: this.center_y,
      center_z: this.center_z,
      radius: this.radius,
      extend_start: this.extend_start,
      extend_end: this.extend_end,
    };
  }

  get filled() {
    return this.kind === "circle" || (this.kind === "polygon" && this.closed);
  }

  // A short description for the index, since a shape has no coordinates of
  // its own to show
  summary() {
    if (this.kind === "circle") {
      return `circle r${Math.round(this.radius || 0).toLocaleString()} at ${[
        this.center_x,
        this.center_y,
        this.center_z,
      ]
        .filter((value) => value !== null && value !== undefined)
        .map((value) => Math.round(value))
        .join(", ")}`;
    }
    if (this.geometry?.type === "formula" || this.geometry?.type === "vector") {
      return this.definition.split("\n").map((line) => line.trim()).filter(Boolean).join(", ");
    }
    return `${this.closed ? "area" : "path"} · ${(this.geometry?.points || []).length} points`;
  }

  // The middle of the shape, which is where its name belongs. A line has no
  // middle of its own, so the middle of whatever is on screen stands in.
  labelAnchor() {
    if (!this.geometry) {
      return null;
    }

    if (this.geometry.type === "circle") {
      return this.toPlane(this.geometry.center);
    }

    if (this.geometry.type === "points") {
      const corners = (this.geometry.points || [])
        .map((coords) => this.toPlane(coords))
        .filter(Boolean);
      if (corners.length === 0) {
        return null;
      }

      return [
        corners.reduce((total, [h]) => total + h, 0) / corners.length,
        corners.reduce((total, [, v]) => total + v, 0) / corners.length,
      ];
    }

    const segment =
      this.geometry.type === "vector" ? this.vectorSegment() : this.formulaSegment();
    if (!segment) {
      return null;
    }

    return [
      (segment[0][0] + segment[1][0]) / 2,
      (segment[0][1] + segment[1][1]) / 2,
    ];
  }

  labelBox(ctx) {
    if (!this.name) {
      return null;
    }
    const anchor = this.labelAnchor();
    if (!anchor) {
      return null;
    }

    ctx.font = LABEL_FONT;
    const width = ctx.measureText(this.name).width;
    const [sx, sy] = this.map.screen(anchor[0], anchor[1]);

    return { x: sx - width / 2 - 3, y: sy - 9, width: width + 6, height: 18 };
  }

  drawLabel([dx, dy] = [0, 0]) {
    const anchor = this.labelAnchor();
    if (!this.name || !anchor) {
      return;
    }
    const ctx = this.map.ctx;

    ctx.fillStyle = Settings.colors.label;
    ctx.font = LABEL_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    this.map.upright(ctx, this.map.fx(anchor[0]), this.map.fv(anchor[1]), (x, y) =>
      ctx.fillText(this.name, x + dx, y + dy),
    );
  }

  draw() {
    if (!this.geometry) {
      return;
    }
    const ctx = this.map.ctx;

    ctx.save();
    ctx.strokeStyle = this.color;
    ctx.fillStyle = this.color;
    ctx.lineWidth = 2;

    if (this.geometry.type === "circle") {
      this.drawCircle(ctx);
    } else if (this.geometry.type === "points") {
      this.drawPoints(ctx);
    } else if (this.geometry.type === "vector") {
      this.drawVector(ctx);
    } else if (this.geometry.type === "formula") {
      this.drawFormula(ctx);
    }

    ctx.restore();
  }

  // World coordinates for the plane on screen, or null if this point has
  // nothing to say about one of the axes being looked at
  toPlane(coords) {
    const h = coords[AXIS_INDEX[this.map.horizontalAxis]];
    const v = coords[AXIS_INDEX[this.map.verticalAxis]];

    return h === null || h === undefined || v === null || v === undefined ? null : [h, v];
  }

  // A direction has no position, so a missing axis means "no movement" rather
  // than "nowhere"
  toPlaneDelta(coords) {
    return [this.map.horizontalAxis, this.map.verticalAxis].map(
      (axis) => coords[AXIS_INDEX[axis]] || 0,
    );
  }

  shade(ctx) {
    ctx.globalAlpha = this.opacity / 100;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawCircle(ctx) {
    const center = this.toPlane(this.geometry.center);
    if (!center || !this.geometry.radius) {
      return;
    }

    ctx.beginPath();
    ctx.arc(
      this.map.fx(center[0]),
      this.map.fv(center[1]),
      Math.abs(this.geometry.radius) * this.map.zoom,
      0,
      2 * Math.PI,
    );

    this.shade(ctx);
    ctx.stroke();
  }

  // One list of points, closed and shaded as an area or left open as a path
  drawPoints(ctx) {
    const points = (this.geometry.points || [])
      .map((coords) => this.toPlane(coords))
      .filter(Boolean);
    if (points.length < 2) {
      return;
    }

    ctx.beginPath();
    points.forEach(([h, v], index) => {
      const method = index === 0 ? "moveTo" : "lineTo";
      ctx[method](this.map.fx(h), this.map.fv(v));
    });

    if (this.closed) {
      ctx.closePath();
      this.shade(ctx);
    }
    ctx.stroke();

    if (this.show_coords) {
      this.drawPointLabels(ctx);
    }
  }

  // The corners, written out as they were typed, for checking a shape against
  // coordinates read off somewhere else
  drawPointLabels(ctx) {
    ctx.save();
    ctx.fillStyle = Settings.colors.label;
    ctx.globalAlpha = 0.8;
    ctx.font = "9px Arial";
    ctx.textAlign = "left";

    (this.geometry.points || []).forEach((coords) => {
      const place = this.toPlane(coords);
      if (!place) {
        return;
      }
      this.map.upright(ctx, this.map.fx(place[0]), this.map.fv(place[1]), (x, y) =>
        ctx.fillText(coordsLabel(coords), x + 5, y - 4),
      );
    });

    ctx.restore();
  }

  // A start, a heading, and how far it runs. Without a length it simply
  // carries on off the edge of the view.
  vectorSegment() {
    if (!this.geometry.direction) {
      return null;
    }
    const start = this.toPlane(this.geometry.start);
    const delta = this.toPlaneDelta(this.geometry.direction);
    // A heading with nothing to say about this plane - due south seen from
    // the south is a point, not a line
    if (!start || (delta[0] === 0 && delta[1] === 0)) {
      return null;
    }

    const reach = (this.map.widthFx + this.map.heightFy) * 2;
    const length = this.geometry.length;
    let from = start;
    let to = length
      ? [start[0] + delta[0] * length, start[1] + delta[1] * length]
      : pushOut(start, [start[0] + delta[0], start[1] + delta[1]], reach);

    if (length && this.extend_end) {
      to = pushOut(start, to, reach);
    }
    if (this.extend_start) {
      from = pushOut(to, start, reach);
    }

    return [from, to];
  }

  // Only a vector that actually stops somewhere has an end to point at
  get vectorStops() {
    return !!this.geometry.length && !this.extend_end;
  }

  drawVector(ctx) {
    const segment = this.vectorSegment();
    if (!segment) {
      return;
    }
    const [from, to] = segment;

    const [x1, y1, x2, y2] = [
      this.map.fx(from[0]),
      this.map.fv(from[1]),
      this.map.fx(to[0]),
      this.map.fv(to[1]),
    ];

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // An arrow head says which way it points, unless that end runs off forever
    if (this.vectorStops) {
      drawArrowHead(ctx, x1, y1, x2, y2, this.color);
    }
  }

  drawFormula(ctx) {
    const segment = this.formulaSegment();
    if (!segment) {
      return;
    }

    ctx.beginPath();
    ctx.moveTo(this.map.fx(segment[0][0]), this.map.fv(segment[0][1]));
    ctx.lineTo(this.map.fx(segment[1][0]), this.map.fv(segment[1][1]));
    ctx.stroke();
  }

  // Where the formula crosses the part of the world currently on screen. A
  // line whose axes are not both in this plane cannot be drawn at all.
  formulaSegment() {
    const map = this.map;
    const relation = this.geometry.relation;
    if (!relation) {
      return null;
    }

    const bounds = this.geometry.bounds || [];
    const [H, V] = [map.horizontalAxis, map.verticalAxis];
    const vp = map.viewport();
    const hRange = [vp.x1, vp.x2];
    const vRange = [map.unproject(vp.v1), map.unproject(vp.v2)].sort((a, b) => a - b);
    const { axis, from, coef, offset } = relation;

    if (from === null) {
      if (axis === H) {
        const [lo, hi] = clampRange(vRange, bounds, V);
        return lo < hi ? [[offset, lo], [offset, hi]] : null;
      }
      if (axis === V) {
        const [lo, hi] = clampRange(hRange, bounds, H);
        return lo < hi ? [[lo, offset], [hi, offset]] : null;
      }
      return null;
    }

    if (axis === V && from === H) {
      const [lo, hi] = clampSloped(hRange, bounds, H, V, coef, offset);
      return lo < hi ? [[lo, coef * lo + offset], [hi, coef * hi + offset]] : null;
    }
    if (axis === H && from === V) {
      const [lo, hi] = clampSloped(vRange, bounds, V, H, coef, offset);
      return lo < hi ? [[coef * lo + offset, lo], [coef * hi + offset, hi]] : null;
    }

    return null;
  }
}

// Only the axes the point actually gave, so it reads back the way it was
// written rather than inventing a height that was never there
function coordsLabel(coords) {
  return `(${coords
    .filter((value) => value !== null && value !== undefined)
    .map((value) => Math.round(value))
    .join(", ")})`;
}

function drawArrowHead(ctx, x1, y1, x2, y2, color) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = 9;

  ctx.save();
  ctx.translate(x2, y2);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, size / 2);
  ctx.lineTo(-size, -size / 2);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function pushOut([fromH, fromV], [toH, toV], reach) {
  const [dh, dv] = [toH - fromH, toV - fromV];
  const length = Math.hypot(dh, dv);
  if (length === 0) {
    return [toH, toV];
  }

  return [toH + (dh / length) * reach, toV + (dv / length) * reach];
}

function clampRange([lo, hi], bounds, axis) {
  bounds
    .filter((bound) => bound.axis === axis)
    .forEach((bound) => {
      if (bound.op.startsWith(">")) {
        lo = Math.max(lo, bound.value);
      } else {
        hi = Math.min(hi, bound.value);
      }
    });

  return [lo, hi];
}

// A bound on the axis the line is solved for still limits how far it runs, so
// it is turned back into a bound on the axis being stepped along.
function clampSloped(range, bounds, paramAxis, dependentAxis, coef, offset) {
  let [lo, hi] = clampRange(range, bounds, paramAxis);
  if (coef === 0) {
    return [lo, hi];
  }

  bounds
    .filter((bound) => bound.axis === dependentAxis)
    .forEach((bound) => {
      const at = (bound.value - offset) / coef;
      if (bound.op.startsWith(">") === coef > 0) {
        lo = Math.max(lo, at);
      } else {
        hi = Math.min(hi, at);
      }
    });

  return [lo, hi];
}
