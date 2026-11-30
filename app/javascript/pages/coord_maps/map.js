import Point from "pages/coord_maps/point";
import Settings from "pages/coord_maps/settings";
import { addMapListeners } from "pages/coord_maps/mouse_interactions";

const MIN_ZOOM = 0.002;
const MAX_ZOOM = 40;
// Blocks along a chunk's side, and the height of a chunk section
const CHUNK = 16;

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
    this.id = Number(data.mapId);
    this.name = data.mapName;
    this.world = data.world;
    // What settings are kept against, since a world's address can change
    this.worldId = Number(data.worldId) || null;
    this.axes = data.axes || "xz";
    this.defaultPlane = data.axes === "xy" ? "xy" : "xz";
    this.hasElevation = data.elevation === "true";
    // How many of the world's blocks one block of this map covers
    this.scale = parseFloat(data.scale) || 1;

    this.homePointId = null;
    this.worldMaps = [];

    this.pointsUrl = data.pointsUrl;
    this.worldPointsUrl = data.worldPointsUrl;
    this.shapesUrl = data.shapesUrl;
    this.stateUrl = data.stateUrl;
    this.hereUrl = data.hereUrl;
    this.entitiesUrl = data.entitiesUrl;

    // Its id first, then the names it used to be filed under
    Settings.load(
      [this.id, this.key, data.defaultMap === "true" ? this.world : null],
      parseSettings(data.settings),
      this.worldId,
    );

    this.zoom = 1;
    this.x = -100;
    this.y = -100;

    this.mouse = null;
    this.hoverX = null;
    this.hoverY = null;
    this.rotation = 0;
    this.turning = null;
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

  // Whatever the server last said about the map itself, rather than its points
  adopt(state) {
    if (!state) {
      return;
    }
    this.homePointId = state.home_point_id || null;
    this.worldMaps = state.world?.maps || [];
  }

  // Becomes another of the world's maps, on the same page and canvas: its
  // address, how it is drawn, and how this browser last looked at it
  retarget(other) {
    clearTimeout(this.viewTimer);

    this.key = other.friendly_url;
    this.id = other.id;
    this.name = other.name;
    this.axes = other.axes || "xz";
    this.defaultPlane = this.axes === "xy" ? "xy" : "xz";
    this.hasElevation = this.axes === "xyz";
    this.scale = other.scale || 1;
    this.homePointId = null;
    this.mouse = null;

    const base = `/map/${encodeURIComponent(other.friendly_url)}`;
    this.pointsUrl = `${base}/coord_points`;
    this.shapesUrl = `${base}/coord_shapes`;
    this.stateUrl = `${base}/state`;
    this.canvas.dataset.map = other.friendly_url;

    Settings.load([other.id, other.friendly_url], other.settings || {}, this.worldId);
  }

  // Where the middle of the canvas is on the map. The view turns about the
  // middle, so this holds however it is turned.
  centre() {
    return [this.absX(this.width / 2), this.absV(this.height / 2)];
  }

  // The rest of this world, which is all that can be laid over this map
  get otherMaps() {
    return (this.worldMaps || []).filter((other) => other.id !== this.id);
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

  // Which way each edge of the screen points, described however the caller
  // asks. Everything that labels a direction goes through here, so the words
  // and the axes can never disagree about which side is which.
  sides(describe) {
    return {
      right: describe(this.horizontalAxis, true),
      left: describe(this.horizontalAxis, false),
      bottom: describe(this.verticalAxis, this.verticalSign > 0),
      top: describe(this.verticalAxis, this.verticalSign < 0),
    };
  }

  // North is -z and east is +x. In a side view the vertical axis is height,
  // which is not a compass direction at all.
  bearings() {
    return this.sides((axis, positive) => {
      if (axis === "x") {
        return positive ? "E" : "W";
      }
      if (axis === "z") {
        return positive ? "S" : "N";
      }
      return positive ? "up" : "down";
    });
  }

  // The same four directions written as the coordinate that grows that way
  axisMarks() {
    return this.sides((axis, positive) => `${positive ? "+" : "-"}${axis.toUpperCase()}`);
  }

  // World value to the vertical space the view pans and zooms in, and back
  project(value) {
    return value * this.verticalSign;
  }
  unproject(value) {
    return value * this.verticalSign;
  }

  // How far the whole view has been turned, in radians, about the middle of
  // the canvas. Everything below works in "flat" screen space - the space the
  // map would occupy if it were not turned - and this is applied on the way
  // out to the canvas.
  setRotation(angle) {
    if (!isFinite(angle)) {
      return this.rotation;
    }
    // Kept in -pi..pi so the number stays readable, and snapped when it is
    // near enough to straight that the difference is not worth keeping
    const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));

    this.rotation = Math.abs(wrapped) < 1e-6 ? 0 : wrapped;
    this.persistView();

    return this.rotation;
  }

  get turned() {
    return this.rotation !== 0;
  }

  // Flat screen space to where it actually lands on the canvas, and back
  rotateScreen(x, y) {
    return spin(x, y, this.width / 2, this.height / 2, this.rotation);
  }
  unrotateScreen(x, y) {
    return spin(x, y, this.width / 2, this.height / 2, -this.rotation);
  }

  // The angle from the middle of the canvas out to a point on it, which is
  // what a turning drag is measured by
  angleTo(sx, sy) {
    return Math.atan2(sy - this.height / 2, sx - this.width / 2);
  }

  // A drag is felt in canvas directions, so it has to be turned back before it
  // can be added to a position in flat space
  unrotateDelta(dx, dy) {
    const [cos, sin] = [Math.cos(-this.rotation), Math.sin(-this.rotation)];

    return [dx * cos - dy * sin, dx * sin + dy * cos];
  }

  // Where a position in world space lands in the plane on screen, scaled by
  // whatever another of this world's maps counts in. Only the ground is
  // scaled between maps, never the height.
  planeFor(position, factor = 1) {
    const h = position?.[this.horizontalAxis];
    const v = position?.[this.verticalAxis];
    if (h === null || h === undefined || v === null || v === undefined) {
      return null;
    }
    const scaled = (axis, value) => (axis === "y" ? value : value * factor);

    return [scaled(this.horizontalAxis, h), scaled(this.verticalAxis, v)];
  }

  // Where a world coordinate actually lands on the canvas
  screen(h, v) {
    return this.screenAt(h, this.project(v));
  }

  screenAt(h, projectedV) {
    return this.rotateScreen(this.fx(h), this.fvp(projectedV));
  }

  // Text has to stay the right way up while the map underneath is turned
  upright(ctx, x, y, draw) {
    if (!this.turned) {
      return draw(x, y);
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-this.rotation);
    draw(0, 0);
    ctx.restore();
  }

  // Turns the canvas so everything drawn in flat space lands where it should
  applyRotation(ctx) {
    if (!this.turned) {
      return;
    }
    ctx.translate(this.width / 2, this.height / 2);
    ctx.rotate(this.rotation);
    ctx.translate(-this.width / 2, -this.height / 2);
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

    // A turned view needs the content's corners to fit, not just its sides
    const cos = Math.abs(Math.cos(map.rotation));
    const sin = Math.abs(Math.sin(map.rotation));
    const across = spanX * cos + spanV * sin;
    const down = spanX * sin + spanV * cos;

    const zoom = Math.min(map.width / across, map.height / down) || 1;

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
    this.rotation = isFinite(view.rotation) ? view.rotation : 0;
    return true;
  }

  // Panning fires every frame, so the write is held back until it settles
  persistView() {
    if (!Settings.get("rememberView")) {
      return;
    }
    clearTimeout(this.viewTimer);
    this.viewTimer = setTimeout(
      () => Settings.saveView({
        x: this.x,
        y: this.y,
        zoom: this.zoom,
        rotation: this.rotation,
      }),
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

  // Where the mouse actually is on the canvas
  canvasPointer(evt) {
    const rect = this.canvas.getBoundingClientRect();

    return { sx: evt.clientX - rect.left, sy: evt.clientY - rect.top };
  }

  // ...and the same spot in flat space, which is what the projection uses
  pointer(evt) {
    const { sx, sy } = this.canvasPointer(evt);
    const [fx, fy] = this.unrotateScreen(sx, sy);

    return { sx: fx, sy: fy };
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

  // In flat space, the region that has to be drawn for the canvas to be
  // covered. Turning the view puts its corners outside the plain rectangle.
  viewport() {
    const flat = {
      x1: this.x,
      v1: this.y,
      x2: this.x + this.widthFx,
      v2: this.y + this.heightFy,
    };
    if (!this.turned) {
      return flat;
    }

    const reach = Math.hypot(this.widthFx, this.heightFy) / 2;
    const [cx, cv] = [(flat.x1 + flat.x2) / 2, (flat.v1 + flat.v2) / 2];

    return { x1: cx - reach, v1: cv - reach, x2: cx + reach, v2: cv + reach };
  }

  // How many blocks across and down the window currently covers
  viewSpan() {
    return { width: this.widthFx, height: this.heightFy };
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

  // How many blocks between grid lines, aiming for about ten across the view.
  // Decimal steps read naturally; chunk steps double, so every line lands on a
  // Minecraft chunk boundary and every sixteenth on a region.
  spacing() {
    if (Settings.get("gridStep") === "chunks") {
      return this.chunkSpacing();
    }

    const target = this.widthFx / 10;
    if (target <= 0 || !isFinite(target)) {
      return 1;
    }

    const exp = Math.floor(Math.log10(target));

    return (
      [10, 5, 1].map((base) => base * 10 ** exp).find((base) => base <= target) || 1
    );
  }

  // The chunk grid's spacing, whichever grid is showing, since the zoom level
  // is counted in it
  chunkSpacing() {
    const target = this.widthFx / 10;
    if (target <= 0 || !isFinite(target)) {
      return 1;
    }
    return Math.max(1, 2 ** Math.floor(Math.log2(target)));
  }

  // 1 where the grid draws every chunk boundary and nothing else, doubling each
  // time a dashed line appears between them and halving each time every other
  // one is left out
  get zoomLevel() {
    return CHUNK / this.chunkSpacing();
  }

  // The closest a level goes, where its squares are as big as they get before
  // the next level splits them. A hair short of the edge itself, so rounding
  // cannot tip it over into the next one.
  zoomFor(level) {
    const spacing = CHUNK / level;
    return this.width / (10 * spacing * 1.001);
  }

  // Drawn straight onto the canvas rather than through the turned context, so
  // that a line can be clipped to what is actually visible and labelled there.
  drawGrid() {
    const ctx = this.ctx;
    const colors = Settings.colors;

    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, this.width, this.height);

    const vp = this.viewport();
    const div = (this.gridSpacing = this.spacing());
    const lines = [];

    for (let h = Math.floor(vp.x1 / div) * div; h < vp.x2 + div; h += div) {
      const segment = this.clipLine(this.screenAt(h, vp.v1), this.screenAt(h, vp.v2));
      if (segment) {
        lines.push({ value: h, vertical: true, segment });
      }
    }
    for (let p = Math.floor(vp.v1 / div) * div; p < vp.v2 + div; p += div) {
      const segment = this.clipLine(this.screenAt(vp.x1, p), this.screenAt(vp.x2, p));
      if (segment) {
        lines.push({ value: this.unproject(p), vertical: false, segment });
      }
    }

    // Counting in chunks, a line between two chunk boundaries is only there to
    // count blocks by, so it is dashed and the boundaries stay solid
    const chunks = Settings.get("gridStep") === "chunks";
    const between = ({ value }) => chunks && Math.round(value) % CHUNK !== 0;

    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    const rest = lines.filter(({ value }) => value !== 0);
    rest.filter((line) => !between(line)).forEach(({ segment }) => this.drawLine(...segment));
    ctx.setLineDash([4, 4]);
    rest.filter(between).forEach(({ segment }) => this.drawLine(...segment));
    ctx.setLineDash([]);

    ctx.strokeStyle = colors.axis;
    ctx.lineWidth = 2;
    lines.filter(({ value }) => value === 0).forEach(({ segment }) => this.drawLine(...segment));

    if (chunks && div > CHUNK) {
      this.drawSkippedChunks(lines, vp, div, colors);
    }

    if (Settings.get("gridLabels")) {
      this.drawGridLabels(lines, colors);
    }
  }

  // Zoomed out past one line per chunk, the chunk boundaries left out are
  // ticked along the lines that are drawn, the way a ruler marks what it does
  // not number. Each tick points the way its boundary would run. Too close
  // together to tell apart and they are left off, since the level then says it.
  drawSkippedChunks(lines, vp, div, colors) {
    const apart = CHUNK * this.zoom;
    if (apart < 5) {
      return;
    }

    const ctx = this.ctx;
    const [ox, oy] = this.screenAt(0, 0);
    const across = (h, p) => {
      const [x, y] = this.screenAt(h, p);
      const length = Math.hypot(x - ox, y - oy) || 1;
      return [(x - ox) / length, (y - oy) / length];
    };
    // A tick on a vertical line marks a boundary running across it, the way h
    // grows, and a tick on a horizontal line one running the way p grows
    const runs = { vertical: across(1, 0), horizontal: across(0, 1) };
    const reach = Math.min(4, apart / 3);
    const margin = 8;
    const onScreen = ([x, y]) =>
      x > -margin && y > -margin && x < this.width + margin && y < this.height + margin;

    ctx.save();
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();

    const tick = (h, p, [dx, dy]) => {
      const at = this.screenAt(h, p);
      if (!onScreen(at)) {
        return;
      }
      ctx.moveTo(at[0] - dx * reach, at[1] - dy * reach);
      ctx.lineTo(at[0] + dx * reach, at[1] + dy * reach);
    };

    lines.forEach(({ value, vertical }) => {
      if (vertical) {
        for (let p = Math.ceil(vp.v1 / CHUNK) * CHUNK; p <= vp.v2; p += CHUNK) {
          if (p % div !== 0) {
            tick(value, p, runs.vertical);
          }
        }
        return;
      }
      const p = this.project(value);
      for (let h = Math.ceil(vp.x1 / CHUNK) * CHUNK; h <= vp.x2; h += CHUNK) {
        if (h % div !== 0) {
          tick(h, p, runs.horizontal);
        }
      }
    });

    ctx.stroke();
    ctx.restore();
  }

  // Coordinates written where each line comes onto the screen, so a position
  // can be read off the grid without hunting for the origin
  drawGridLabels(lines, colors) {
    const ctx = this.ctx;

    ctx.fillStyle = colors.label;
    ctx.globalAlpha = 0.55;
    ctx.font = "10px Arial";
    ctx.textAlign = "left";

    // Turning the view can bring both families of lines in through the same
    // edge, so anything that would land on top of a label already written is
    // left off rather than stacked up
    const placed = [];

    lines.forEach(({ value, vertical, segment }) => {
      const [x1, y1, x2, y2] = segment;
      // The end of the visible run nearest the top, or the left, of the canvas
      const first = vertical ? y1 <= y2 : x1 <= x2;
      const [ax, ay] = first ? [x1, y1] : [x2, y2];

      if (placed.some(([px, py]) => Math.abs(px - ax) < 40 && Math.abs(py - ay) < 14)) {
        return;
      }
      placed.push([ax, ay]);

      // Straight on, which axis a number belongs to is obvious from the edge
      // it is written on. Turned, both families can arrive at the same edge,
      // so they have to say which they are.
      const number = Math.round(value).toLocaleString();
      const axis = vertical ? this.horizontalAxis : this.verticalAxis;

      ctx.fillText(this.turned ? `${axis} ${number}` : number, ax + 3, ay + 11);
    });

    ctx.globalAlpha = 1;
  }

  // The part of a line that is actually on the canvas, or nothing
  clipLine([x1, y1], [x2, y2]) {
    let [t0, t1] = [0, 1];
    const [dx, dy] = [x2 - x1, y2 - y1];
    const edges = [
      [-dx, x1],
      [dx, this.width - x1],
      [-dy, y1],
      [dy, this.height - y1],
    ];

    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) {
          return null;
        }
        continue;
      }
      const r = q / p;
      if (p < 0) {
        if (r > t1) {
          return null;
        }
        t0 = Math.max(t0, r);
      } else {
        if (r < t0) {
          return null;
        }
        t1 = Math.min(t1, r);
      }
    }

    return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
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

// Turn a point about a centre
function spin(x, y, cx, cy, angle) {
  if (angle === 0) {
    return [x, y];
  }
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [dx, dy] = [x - cx, y - cy];

  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

function parseSettings(text) {
  try {
    return JSON.parse(text || "{}") || {};
  } catch {
    return {};
  }
}
