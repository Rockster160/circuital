import Point from "pages/coord_maps/point";
import Settings from "pages/coord_maps/settings";
import { addMapListeners } from "pages/coord_maps/mouse_interactions";

const MIN_ZOOM = 0.002;
const MAX_ZOOM = 40;

export default class Map {
  static #instance = null;
  static get instance() {
    return Map.#instance;
  }

  constructor(canvas, ctx) {
    this.canvas = canvas;
    this.ctx = ctx;

    // A map declares which coordinates it uses. x is always horizontal; the
    // vertical axis is z for Minecraft-style maps and y for flat x/y ones.
    const data = canvas.dataset;
    this.key = data.map;
    this.axes = data.axes || "xz";
    this.defaultPlane = data.axes === "xy" ? "xy" : "xz";
    this.hasElevation = data.elevation === "true";
    this.dimension = data.dimension || null;
    this.pairedDimension = data.pairedDimension || null;
    this.coordinateRatio = parseFloat(data.coordinateRatio) || 1;
    this.scale = parseFloat(data.scale) || 1;

    this.pointsUrl = data.pointsUrl;
    this.shapesUrl = data.shapesUrl;
    this.stateUrl = data.stateUrl;

    Settings.load(this.key);

    this.zoom = 1;
    this.x = -100;
    this.y = -100;

    this.mouse = null;
    this.hoverX = null;
    this.hoverY = null;
    this.measuring = false;
    this.measure = null;
    this.gridSpacing = 1;
    this.viewTimer = null;

    this.init();
    Map.#instance = this;
  }

  init() {
    this.dragging = false;
    addMapListeners(this);
  }

  // The same world can be looked at down any pair of its axes. x/z is the map
  // from above; anything with y in it is a side on view of the same points.
  planes() {
    if (this.axes !== "xyz") {
      return [[this.defaultPlane, this.axes === "xy" ? "X / Y" : "X / Z"]];
    }
    return [
      ["xz", "Top down (X / Z)"],
      ["xy", "Height, looking north (X / Y)"],
      ["zy", "Height, looking east (Z / Y)"],
    ];
  }

  get plane() {
    const chosen = Settings.get("plane");
    return this.planes().some(([value]) => value === chosen) ? chosen : this.defaultPlane;
  }

  get horizontalAxis() {
    return this.plane[0];
  }

  get verticalAxis() {
    return this.plane[1];
  }

  // Height should read upwards, unlike z which runs the same way as screen y
  get verticalSign() {
    return this.verticalAxis === "y" ? -1 : 1;
  }

  // Whichever axis is not on screen. Points are stacked along it, so in the
  // top down view that is height and in a side view it is distance away.
  get depthAxis() {
    if (this.axes !== "xyz") {
      return null;
    }
    return ["x", "y", "z"].find((axis) => !this.plane.includes(axis));
  }

  // Which way each edge of the screen points in the world. North is -z, east
  // is +x, and in a side view the vertical axis is height rather than a
  // compass direction at all.
  bearings() {
    const label = (axis, positive) => {
      if (axis === "x") {
        return positive ? "E" : "W";
      }
      if (axis === "z") {
        return positive ? "S" : "N";
      }
      return positive ? "up" : "down";
    };

    return {
      right: label(this.horizontalAxis, true),
      left: label(this.horizontalAxis, false),
      bottom: label(this.verticalAxis, this.verticalSign > 0),
      top: label(this.verticalAxis, this.verticalSign < 0),
    };
  }

  // World value to the vertical space the view pans and zooms in, and back
  project(value) {
    return value * this.verticalSign;
  }
  unproject(value) {
    return value * this.verticalSign;
  }

  static recenter(h, v, zoom) {
    let map = this.instance;
    map.setZoom(zoom || 1);
    map.x = (h === undefined ? 0 : h) - map.widthFx / 2;
    map.y = map.project(v === undefined ? 0 : v) - map.heightFy / 2;
    map.persistView();
  }

  // Fit every point on screen
  static constrain() {
    let map = this.instance;
    const points = Point.points;
    if (points.length === 0) {
      return this.recenter();
    }
    if (points.length === 1) {
      return this.recenter(points[0].h, points[0].v, 1);
    }

    // Measured in the projected space the view actually pans in
    let minX = Infinity,
      minV = Infinity,
      maxX = -Infinity,
      maxV = -Infinity;
    points.forEach((point) => {
      const v = map.project(point.v);
      minX = Math.min(point.h, minX);
      minV = Math.min(v, minV);
      maxX = Math.max(point.h, maxX);
      maxV = Math.max(v, maxV);
    });

    // Pad by a share of the span rather than of the coordinates themselves,
    // so a map sitting far from the origin is not padded off screen.
    const padding = 0.08;
    const spanX = (maxX - minX || 100) * (1 + padding * 2);
    const spanV = (maxV - minV || 100) * (1 + padding * 2);

    const zoom = Math.min(map.width / spanX, map.height / spanV) || 1;

    this.recenter((maxX + minX) / 2, map.unproject((maxV + minV) / 2), zoom);
  }

  static panTo(h, v, zoom) {
    const map = this.instance;
    this.recenter(h, v, zoom === undefined ? Math.max(map.zoom, 0.6) : zoom);
  }

  restoreView() {
    const view = Settings.get("rememberView") && Settings.get("view");
    if (!view || !isFinite(view.x) || !isFinite(view.y) || !isFinite(view.zoom)) {
      return false;
    }
    this.x = view.x;
    this.y = view.y;
    this.setZoom(view.zoom);
    return true;
  }

  // Panning fires every frame, so the write is held back until it settles
  persistView() {
    if (!Settings.get("rememberView")) {
      return;
    }
    clearTimeout(this.viewTimer);
    this.viewTimer = setTimeout(
      () => Settings.saveView({ x: this.x, y: this.y, zoom: this.zoom }),
      300,
    );
  }

  setZoom(zoom) {
    if (!isFinite(zoom) || zoom <= 0) {
      zoom = 1;
    }
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    return this.zoom;
  }

  // Zoom around a point on screen, leaving whatever is under it in place
  zoomAt(sx, sy, factor) {
    const worldX = this.absX(sx);
    const projectedV = this.y + sy * this.invZoom;

    this.setZoom(this.zoom * factor);

    this.x = worldX - sx * this.invZoom;
    this.y = projectedV - sy * this.invZoom;
    this.persistView();
  }

  // Canvas coordinates for a mouse event, independent of where the canvas sits
  pointer(evt) {
    const rect = this.canvas.getBoundingClientRect();
    return { sx: evt.clientX - rect.left, sy: evt.clientY - rect.top };
  }

  worldAt(evt) {
    const { sx, sy } = this.pointer(evt);
    return { h: this.absX(sx), v: this.absV(sy) };
  }

  get invZoom() {
    return 1 / this.zoom;
  }
  get width() {
    return this.canvas.clientWidth;
  }
  get height() {
    return this.canvas.clientHeight;
  }
  get widthFx() {
    return this.width * this.invZoom;
  }
  get heightFy() {
    return this.height * this.invZoom;
  }

  // Convert "screen" coordinates to coordinates on the map
  absX(val) {
    return this.x + val * this.invZoom;
  }
  // East is +x and north is -z (Minecraft convention), so drawing z straight
  // onto screen y - which also grows downwards - puts north up. Height is
  // flipped on the way through so it reads upwards instead.
  absV(val) {
    return this.unproject(this.y + val * this.invZoom);
  }

  // Convert coordinates on the map to "screen" coordinates
  fx(val) {
    return (val - this.x) * this.zoom;
  }
  fv(val) {
    return this.fvp(this.project(val));
  }

  // Screen y for a value that is already in projected space
  fvp(projected) {
    return (projected - this.y) * this.zoom;
  }

  viewport() {
    return {
      x1: this.x,
      v1: this.y,
      x2: this.x + this.widthFx,
      v2: this.y + this.heightFy,
    };
  }

  // How many blocks across and down the window currently covers
  viewSpan() {
    return { width: this.widthFx, height: this.heightFy };
  }

  // The same place in the paired dimension. Minecraft floors when it divides
  // by eight, so a portal built at the rounded coordinate would miss.
  convert(val) {
    return Math.floor(val * this.coordinateRatio);
  }

  drawLine(x1, y1, x2, y2) {
    this.ctx.beginPath();
    this.ctx.moveTo(x1, y1);
    this.ctx.lineTo(x2, y2);
    this.ctx.stroke();
  }

  dotPath(cx, cy, diameter) {
    let path = new Path2D();
    path.arc(cx, cy, diameter / 2, 0, 2 * Math.PI);
    return path;
  }

  squarePath(cx, cy, w) {
    let path = new Path2D();
    path.rect(cx - w / 2, cy - w / 2, w, w);
    return path;
  }

  trianglePath(cx, cy, w) {
    // TODO: Center this better
    let path = new Path2D();
    cy -= w / 7;
    path.moveTo(cx, cy - w / 2);
    path.lineTo(cx + w / 2, cy + w / 2);
    path.lineTo(cx - w / 2, cy + w / 2);
    return path;
  }

  pointyPolyPath(cx, cy, ow, iw, points) {
    let path = new Path2D();
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / points;
    const outerRadius = ow / 2;
    const innerRadius = iw / 2;

    path.moveTo(cx, cy - outerRadius);
    for (let i = 0; i < points; i++) {
      const outerX = cx + Math.cos(rot) * outerRadius;
      const outerY = cy + Math.sin(rot) * outerRadius;
      path.lineTo(outerX, outerY);
      rot += step;

      const innerX = cx + Math.cos(rot) * innerRadius;
      const innerY = cy + Math.sin(rot) * innerRadius;
      path.lineTo(innerX, innerY);
      rot += step;
    }
    path.lineTo(cx, cy - outerRadius);
    return path;
  }

  // Round grid spacing - 1, 5 or 10 blocks at whatever power of ten fits
  spacing() {
    const target = (this.viewport().x2 - this.viewport().x1) / 10;
    const exp = Math.floor(Math.log10(target));
    return (
      [10, 5, 1].map((base) => base * 10 ** exp).find((base) => base <= target) ||
      1
    );
  }

  drawGrid() {
    const ctx = this.ctx;
    const colors = Settings.colors;

    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, this.width, this.height);

    const vp = this.viewport();
    const div = (this.gridSpacing = this.spacing());

    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    for (let x = Math.floor(vp.x1 / div) * div; x < vp.x2 + div; x += div) {
      if (x === 0) {
        continue;
      }
      this.drawLine(this.fx(x), 0, this.fx(x), this.height);
    }
    // The vertical range is already in projected space, so it is stepped
    // through directly rather than back through fv
    for (let v = Math.floor(vp.v1 / div) * div; v < vp.v2 + div; v += div) {
      if (v === 0) {
        continue;
      }
      this.drawLine(0, this.fvp(v), this.width, this.fvp(v));
    }

    ctx.strokeStyle = colors.axis;
    ctx.lineWidth = 2;
    this.drawLine(this.fx(0), 0, this.fx(0), this.height);
    this.drawLine(0, this.fvp(0), this.width, this.fvp(0));

    if (Settings.get("gridLabels")) {
      this.drawGridLabels(div, vp, colors);
    }
  }

  // Coordinates down the left edge and along the top, so you can read a
  // position off the grid without hunting for the origin
  drawGridLabels(div, vp, colors) {
    const ctx = this.ctx;
    ctx.fillStyle = colors.label;
    ctx.globalAlpha = 0.55;
    ctx.font = "10px Arial";

    ctx.textAlign = "left";
    for (let x = Math.floor(vp.x1 / div) * div; x < vp.x2 + div; x += div) {
      ctx.fillText(Math.round(x).toLocaleString(), this.fx(x) + 3, 11);
    }
    for (let v = Math.floor(vp.v1 / div) * div; v < vp.v2 + div; v += div) {
      ctx.fillText(Math.round(this.unproject(v)).toLocaleString(), 3, this.fvp(v) - 3);
    }

    ctx.globalAlpha = 1;
  }

  // The line being dragged out to make a connection, and the measuring tape
  drawOverlays() {
    const ctx = this.ctx;

    if (this.mouse?.dragging && this.mouse.right && this.mouse.point) {
      ctx.strokeStyle = this.mouse.point.color;
      ctx.lineWidth = 3;
      this.drawLine(
        this.fx(this.mouse.h),
        this.fv(this.mouse.v),
        this.hoverX,
        this.hoverY,
      );
    }
  }
}
