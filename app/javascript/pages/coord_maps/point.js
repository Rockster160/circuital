import Modal from "components/modal";
import Toast from "components/toast";
import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";
import Filter from "pages/coord_maps/filter";
import Hidden from "pages/coord_maps/hidden";
import Tracked from "pages/coord_maps/tracked";
import Here from "pages/coord_maps/here";
import Labels from "pages/coord_maps/labels";
import Overlay from "pages/coord_maps/overlay";
import fetchJson from "components/fetchJson";
import describeAge from "pages/coord_maps/age";

export default class Point {
  static points = [];
  static #callbacks = [];
  static #formCallbacks = [];
  static #stateCallbacks = [];

  constructor({
    id,
    x,
    y,
    z,
    h,
    v,
    color,
    name,
    width,
    shape,
    icon,
    pinned,
    tags,
    notes,
    line_to_ids,
    line_from_ids,
    overlay,
    created_at,
  }) {
    this.map = Map.instance;

    this.id = id;
    this.x = x;
    this.y = y === undefined ? null : y;
    this.z = z === undefined ? null : z;
    this.color = color || "#0160FF";
    this.name = name || "";
    this.width = width || 12;
    this.shape = shape || "circle";
    this.icon = icon || "";
    this.pinned = !!pinned;
    this.tags = tags || [];
    this.notes = notes || "";
    this.line_to_ids = line_to_ids || [];
    this.line_from_ids = line_from_ids || [];
    this.createdAt = created_at ? new Date(created_at) : null;
    // Set when it belongs to one of the world's other maps, laid over this one
    this.overlay = overlay || null;

    // Callers that only think in terms of what is on screen
    if (h !== undefined && h !== null) {
      this.h = h;
    }
    if (v !== undefined && v !== null) {
      this.v = v;
    }
  }

  // Which coordinate goes across and which goes down the screen depends on the
  // plane being viewed. Everything that positions a point works through these,
  // so a top down map and a side on one share all the same drawing code.
  get h() {
    return this[this.map.horizontalAxis];
  }
  set h(val) {
    this[this.map.horizontalAxis] = val;
  }

  get v() {
    return this[this.map.verticalAxis];
  }
  set v(val) {
    this[this.map.verticalAxis] = val;
  }

  // Position along the axis you are looking down, which decides what is drawn
  // on top of what. Flat maps are all one layer.
  get depth() {
    const axis = this.map.depthAxis;
    return axis && this[axis] !== null ? this[axis] : 0;
  }

  static add(point_data) {
    const point = new Point(point_data);
    Point.points = Point.points.filter((other) => other.id !== point.id);

    Point.points.push(point);
    return point;
  }

  // Ids are unique across the whole world, so a point on an overlaid map is
  // found the same way as one of this map's own
  static find(id) {
    return this.points.find((point) => point.id === Number(id)) || Overlay.findPoint(id);
  }

  // The point you can see is the one you get: when several overlap, the one
  // drawn on top wins the click.
  static at(h, v) {
    const hits = this.shown.filter((point) => {
      const { h1, h2, v1, v2 } = point.outerBounds();
      return h >= h1 && h <= h2 && v >= v1 && v <= v2;
    });
    if (hits.length === 0) {
      return Overlay.pointAt(h, v);
    }
    return hits.sort((a, b) => a.stackOrder() - b.stackOrder()).pop();
  }

  // The connection running under a spot on the map, if there is one
  static lineAt(h, v) {
    const tolerance = 6 * Map.instance.invZoom;
    let closest = null;

    [...this.shown, ...Overlay.points()].forEach((point) => {
      point.line_to_ids.forEach((id) => {
        const other = Point.find(id);
        // A line to something taken off the map is not there either
        if (!other || Hidden.point(other.id)) {
          return;
        }
        const distance = distanceToSegment(h, v, point, other);
        if (distance <= tolerance && (!closest || distance < closest.distance)) {
          closest = { from: point, to: other, distance };
        }
      });
    });

    return closest;
  }

  // The list, walked outward from home.
  //
  // At each step it takes whichever point is closest to anything already in
  // the list - not just to the last one - so a cluster is finished before the
  // walk sets off across the map, and the nearest cluster comes first.
  static nearestFirst(startId) {
    const remaining = [...Point.points];
    if (remaining.length < 2) {
      return remaining;
    }

    const start = Point.find(startId) || Point.nearestToOrigin(remaining);
    const ordered = remaining.splice(remaining.indexOf(start), 1);
    // How close each point still waiting is to the nearest one already listed,
    // kept alongside `remaining` so the two are spliced together
    const reach = remaining.map((point) => start.groundDistanceTo(point));

    while (remaining.length > 0) {
      let best = 0;
      remaining.forEach((point, index) => {
        // Ties go to the older point, so the same map always reads the same way
        const closer = reach[index] < reach[best];
        const older = reach[index] === reach[best] && point.id < remaining[best].id;
        if (closer || older) {
          best = index;
        }
      });

      const [closest] = remaining.splice(best, 1);
      reach.splice(best, 1);
      ordered.push(closest);

      remaining.forEach((point, index) => {
        reach[index] = Math.min(reach[index], closest.groundDistanceTo(point));
      });
    }

    return ordered;
  }

  // With no home named, start from whatever sits closest to the world origin
  static nearestToOrigin(points) {
    const origin = new Point({ x: 0, y: 0, z: 0 });

    return points.reduce((closest, point) => {
      const [near, best] = [origin.groundDistanceTo(point), origin.groundDistanceTo(closest)];

      return near < best || (near === best && point.id < closest.id) ? point : closest;
    });
  }

  static get home() {
    return Point.find(Map.instance.homePointId);
  }

  // Everything that is actually on the map right now
  // Tracking is asking to see it, so a "!!" in the search never takes a tracked one away
  static get shown() {
    return Point.points.filter((point) =>
      !Hidden.point(point.id) && (point.tracked || !Filter.hides(point)));
  }

  static allTags() {
    const tags = new Set();
    this.points.forEach((point) => point.tags.forEach((tag) => tags.add(tag)));
    return [...tags].sort();
  }

  static new(args) {
    this.form(args);
  }

  static edit(point) {
    this.form(point);
  }

  static create(point_data) {
    const point = point_data.overlay ? Overlay.addPoint(point_data) : Point.add(point_data);
    this.form({ ...point_data, id: null, form: false });
    return point;
  }

  static form({
    id,
    x,
    y,
    z,
    h,
    v,
    name,
    color,
    shape,
    icon,
    pinned,
    tags,
    notes,
    home,
    connect_from_id,
    overlay,
    form = true,
  }) {
    const map = Map.instance;
    const field = (selector) => document.querySelector(selector);
    // A point on an overlaid map is edited in that map's own numbers
    const across = (value) =>
      overlay && value !== null && value !== undefined ? value / overlay.factor : value;

    // A caller that only knows about what is on screen
    const axes = { x, y, z };
    if (h !== undefined) {
      axes[map.horizontalAxis] = h;
    }
    if (v !== undefined) {
      axes[map.verticalAxis] = v;
    }
    ({ x, y, z } = axes);

    if (id) {
      field("input#id").value = id;
      field(".delete-coord").classList.remove("hidden");
    } else {
      field("input#id").value = null;
      field(".delete-coord").classList.add("hidden");
    }
    field("#point-form").dataset.owner = overlay?.slug || "";
    field("input#x").value = round(across(x));
    field("input#y").value = round(y);
    field("input#z").value = round(across(z));
    field("input#color").value = color || "#0160FF";
    field("input#name").value = name || "";
    field("input#tags").value = (tags || []).join(", ");
    field("textarea#notes").value = notes || "";
    field("input#pinned").checked = !!pinned;
    field("input#track_point").checked = id ? Tracked.point(id) : false;
    field("input#home").checked = id ? Number(id) === map.homePointId : false;
    field("select#shape").value = shape || "circle";
    field("input#icon").value = icon || "";
    field("input#connect_from_id").value = connect_from_id || null;

    // Only ask for the coordinates this map actually uses
    field(".field-y").classList.toggle("hidden", !map.axes.includes("y"));
    field(".field-z").classList.toggle("hidden", !map.axes.includes("z"));

    Point.#formCallbacks.forEach((callback) => callback(id));

    if (form) {
      if (!Modal.shown()) {
        Modal.show("#new_point");
      }
    } else {
      Point.submitForm();
    }
  }

  // requestSubmit fires one cancelable submit event. Dispatching the event by
  // hand used to race the browser's own submit and create the point twice.
  static submitForm() {
    const form = document.querySelector("#point-form");
    form.requestSubmit ? form.requestSubmit() : form.submit();
  }

  // Addressed by the world, a point is found on whichever of its maps it is on,
  // so a point laid over from another map is changed the same way as our own
  static endpoint(id) {
    const base = Map.instance.worldPointsUrl;
    return id ? `${base}/${id}` : base;
  }

  // Every write goes through here so a rejected change is reported and the
  // canvas is pulled back in line with what the server actually has.
  static request(url, opts, description) {
    return fetchJson(url, opts).catch((error) => {
      console.error(`[ERROR] Failed to ${description}:`, error);
      Toast.error(`Could not ${description}. ${error.message}`);
      Point.resync();
      throw error;
    });
  }

  static patch(id, attrs) {
    return Point.request(
      Point.endpoint(id),
      { method: "PATCH", body: attrs },
      "save that change",
    );
  }

  // Never merged into a point already on that spot: undoing the create deletes
  // whatever id comes back, which would then be the older point
  static post(attrs) {
    return Point.request(
      Point.endpoint(),
      { method: "POST", body: { ...attrs, map: attrs.map || Map.instance.key, merge: false } },
      "create that point",
    );
  }

  static remove(id) {
    return Point.request(
      Point.endpoint(id),
      { method: "DELETE" },
      "delete that point",
    );
  }

  // Pulls the whole map back from the server, points and shapes together
  static resync() {
    return fetchJson(Map.instance.stateUrl, { method: "GET" })
      .then((data) => {
        Point.setPoints(data.points);
        Point.#stateCallbacks.forEach((callback) => callback(data));
        return data;
      })
      .catch((error) => console.error("[ERROR] Failed to resync:", error));
  }

  // Anything else that needs the rest of a full state payload
  static onState(callback) {
    Point.#stateCallbacks.push(callback);
    return callback;
  }

  static setPoints(points) {
    const map = Map.instance;
    const restore_point = !!map?.mouse?.point;
    const restore_existing_id = restore_point && map.mouse.point.id;
    const old_ids = this.points.map((point) => point.id).filter(Boolean);

    Point.points = [];
    points.forEach((point_data) => Point.add(point_data));

    const added = Point.points.find((point) => !old_ids.includes(point.id));
    Point.#callbacks.forEach((callback) => callback(Point.points, added));

    if (!restore_point) {
      return added;
    }
    if (restore_existing_id) {
      map.mouse.point = Point.find(restore_existing_id);
    } else {
      map.mouse.point = added;
    }
    return added;
  }

  static onChange(callback) {
    Point.#callbacks.push(callback);
    return callback;
  }

  // Called whenever the edit form is filled in, for the parts of it that are
  // not simply a field with a value - tags, connections, converted coordinates
  static onFormRender(callback) {
    Point.#formCallbacks.push(callback);
    return callback;
  }

  static renderForm() {
    const id = document.querySelector("input#id").value;
    Point.#formCallbacks.forEach((callback) => callback(id));
  }

  // Lines and points share one ordering so a low path can run underneath the
  // places above it. Filtered-out points sink to the bottom, pinned ones float,
  // and a tracked one floats above everything.
  static drawables() {
    const items = [];

    this.shown.forEach((point) => {
      // Tracking is asking to see it whatever the search is after
      const faded = !point.tracked && Filter.faded(point);
      items.push({
        line:    false,
        point,
        faded,
        depth:   point.depth,
        pinned:  point.pinned,
        tracked: point.tracked,
      });

      point.line_to_ids.forEach((id) => {
        const other = Point.find(id);
        // A line only exists while both ends are on the map
        if (!other || Hidden.point(other.id)) {
          return;
        }
        items.push({
          line: true,
          point,
          other,
          faded: faded && Filter.faded(other),
          depth: (point.depth + other.depth) / 2,
          pinned: false,
        });
      });
    });

    return items.sort(
      (a, b) =>
        rank(a) - rank(b) || a.depth - b.depth || Number(!a.line) - Number(!b.line),
    );
  }

  static draw() {
    const map = Map.instance;
    const fade = Settings.get("fade") / 100;
    const items = Point.drawables();

    items.forEach((item) => {
      map.ctx.globalAlpha = item.faded ? fade : 1;

      if (item.line) {
        map.ctx.strokeStyle = item.point.color;
        map.ctx.lineWidth = 3;
        map.drawLine(
          map.fx(item.point.h),
          map.fv(item.point.v),
          map.fx(item.other.h),
          map.fv(item.other.v),
        );
      } else {
        item.point.draw();
      }
    });

    map.ctx.globalAlpha = 1;

    // Reversed, so where nothing else settles which of two keeps its name,
    // the one drawn on top does
    items
      .filter((item) => !item.line)
      .reverse()
      .forEach((item) => {
        const alpha = item.faded ? fade : 1;
        const box = item.point.labelBox(map.ctx);
        if (!box) {
          return;
        }

        // A tracked point never gives up its name to anything else. Among the
        // rest, one the search found beats one it did not, then the nearer to
        // you, then the higher up.
        Labels.add({
          priority: item.point.tracked ? 0 : item.faded ? 5000 : 1000,
          away:     item.point.distanceFromYou()?.across,
          height:   item.point.elevation,
          box,
          draw: () => item.point.drawLabel(alpha),
        });
      });
  }

  // Points that have scrolled out of view are pinned to the edge they left by,
  // pointing the way, so somewhere far off is still visible without anything
  // being drawn over the middle of the map.
  static edgeMarker(point) {
    const map = Map.instance;
    // Where it actually lands on the canvas, however the view is turned
    const [sx, sy] = map.screen(point.h, point.v);
    if (sx >= 0 && sx <= map.width && sy >= 0 && sy <= map.height) {
      return null;
    }

    // Clear of the toolbar along the top, snug everywhere else
    const inset = { top: 46, side: 12 };
    const x = Math.min(map.width - inset.side, Math.max(inset.side, sx));
    const y = Math.min(map.height - inset.side, Math.max(inset.top, sy));

    return { x, y, angle: Math.atan2(sy - y, sx - x) };
  }

  // A tracked point keeps its arrow with the edge markers turned off, drawn
  // larger, on top of the rest, and with its name and distance beside it
  static drawEdgeMarkers() {
    const all = Settings.get("edgeMarkers");
    const ctx = Map.instance.ctx;
    const fade = Settings.get("fade") / 100;
    const points = Point.shown
      .filter((point) => all || point.tracked)
      .sort((a, b) => Number(a.tracked) - Number(b.tracked));

    points.forEach((point) => {
      const marker = Point.edgeMarker(point);
      if (!marker) {
        return;
      }
      const size = point.tracked ? 1.7 : 1;

      ctx.save();
      ctx.globalAlpha = point.tracked ? 1 : Filter.faded(point) ? fade : 0.7;
      ctx.translate(marker.x, marker.y);
      ctx.rotate(marker.angle);
      ctx.scale(size, size);
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-4, 4.5);
      ctx.lineTo(-4, -4.5);
      ctx.closePath();
      ctx.fillStyle = point.color;
      ctx.fill();
      ctx.restore();

      if (point.tracked) {
        drawTrackedLabel(ctx, point, marker);
      }
    });
  }

  toJson() {
    const skipAttrs = ["map", "line_to_ids", "line_from_ids", "createdAt"];
    let json = {};
    for (const key in this) {
      !skipAttrs.includes(key) && (json[key] = this[key]);
    }
    return json;
  }

  // The subset of a point the server persists - toJson also carries
  // client-only fields like width, which the controller would reject.
  attrs() {
    return {
      ...this.sourceCoords(),
      ...(this.overlay ? { map: this.overlay.slug } : {}),
      name: this.name,
      color: this.color,
      shape: this.shape,
      icon: this.icon,
      pinned: this.pinned,
      tags: this.tags.join(","),
      notes: this.notes,
    };
  }

  // Where it is on the map it belongs to. An overlaid point that has not been
  // moved keeps exactly the numbers it came with; one dragged here lands on the
  // nearest whole block of its own map.
  sourceCoords() {
    if (!this.overlay) {
      return { x: this.x, y: this.y, z: this.z };
    }
    const { factor, original } = this.overlay;
    const back = (value, was) => {
      if (value === null || value === undefined) {
        return value;
      }
      return was !== null && was !== undefined && value === was * factor
        ? was
        : Math.round(value / factor);
    };

    return { x: back(this.x, original[0]), y: this.y, z: back(this.z, original[2]) };
  }

  save(json) {
    return Point.patch(this.id, json || this.attrs());
  }

  destroy() {
    return Point.remove(this.id);
  }

  connections() {
    return [
      ...this.line_to_ids.map((id) => ({ other: Point.find(id), outgoing: true })),
      ...this.line_from_ids.map((id) => ({ other: Point.find(id), outgoing: false })),
    ].filter(({ other }) => other);
  }

  // Straight line distance as drawn, across whichever plane is on screen
  distanceTo(other) {
    return Math.hypot(this.h - other.h, this.v - other.v);
  }

  // Distance across the ground, whichever way the map is being looked at, so
  // that looking from the side does not reshuffle the list
  groundDistanceTo(other) {
    const axes = this.map.axes === "xy" ? ["x", "y"] : ["x", "z"];

    return Math.hypot(...axes.map((axis) => (this[axis] || 0) - (other[axis] || 0)));
  }

  // Minecraft order, ready to paste into chat or a teleport command
  copyText() {
    const parts = this.map.hasElevation ? [this.x, this.y, this.z] : [this.x, this.v];

    return parts.map((part) => round(part) ?? "~").join(" ");
  }

  coordsText() {
    return `(${this.copyText().replace(/ /g, ", ")})`;
  }

  // Where you died, as the mod pins it, or anything named or marked like one
  get grave() {
    return this.icon === GRAVE_ICON || /^grave\b/i.test(this.name);
  }

  // Seconds since it was first saved, or null for one never saved
  get age() {
    return this.createdAt ? (Date.now() - this.createdAt.getTime()) / 1000 : null;
  }

  // A grave is only worth going back to for so long, so it says how old it is
  get title() {
    return this.grave && this.createdAt ? `${this.name} · ${describeAge(this.age)}` : this.name;
  }

  // What the label is made of, so that measuring it and drawing it can never
  // disagree about how much room it takes
  labelLines() {
    const lines = [];
    const next = () => (lines.length === 0 ? 4 : lines[lines.length - 1].dy + 11);

    if (this.name) {
      lines.push({ text: this.title, font: "11px Arial", dy: next(), alpha: 1 });
    }
    if (Settings.get("coords")) {
      lines.push({ text: this.coordsText(), font: "9px Arial", dy: next(), alpha: 0.65 });
    }
    const away = this.tracked ? this.distanceText() : null;
    if (away) {
      lines.push({ text: away, font: "bold 10px Arial", dy: next(), alpha: 0.9 });
    }

    return lines;
  }

  get tracked() {
    return Tracked.point(this.id);
  }

  // How far it is from you in this map's blocks: across the ground, and up or
  // down when both heights are known. Null with nowhere on a map shown here to
  // measure from.
  distanceFromYou() {
    const here = Here.state;
    const factor = Here.factor;
    if (!here || factor === null) {
      return null;
    }

    // Your position is scaled onto this map the way an overlaid map's points
    // are: the ground, never the height
    const ground = this.map.axes === "xy" ? ["x", "y"] : ["x", "z"];
    const yours = (axis) => (axis === "y" ? 1 : factor) * (here[axis] || 0);
    const across = Math.hypot(...ground.map((axis) => (this[axis] || 0) - yours(axis)));
    const rise = (
      this.elevation !== null && here.y != null
        ? Math.floor(this.elevation) - Math.floor(here.y)
        : 0
    );
    return { across, rise };
  }

  // "340 blocks · 12 down"
  distanceText() {
    const distance = this.distanceFromYou();
    if (!distance) {
      return null;
    }
    const { across, rise } = distance;
    const parts = [`${Math.round(across).toLocaleString()} blocks`];
    if (rise !== 0) {
      parts.push(`${Math.abs(rise)} ${rise > 0 ? "up" : "down"}`);
    }
    return parts.join(" · ");
  }

  // Its height, on a map that has one
  get elevation() {
    return this.map.hasElevation && this.y != null ? this.y : null;
  }

  // Where the label lands on the canvas, however the view is turned
  labelBox(ctx) {
    const lines = this.labelLines();
    if (lines.length === 0) {
      return null;
    }

    const [sx, sy] = this.map.screen(this.h, this.v);
    const width = Math.max(
      ...lines.map(({ text, font }) => {
        ctx.font = font;
        return ctx.measureText(text).width;
      }),
    );

    const top = sy - 6;
    const bottom = sy + lines[lines.length - 1].dy + 4;

    return { x: sx + this.labelGap, y: top, width: width + 2, height: bottom - top };
  }

  clientX() {
    return this.map.fx(this.h);
  }
  clientY() {
    return this.map.fv(this.v);
  }

  // Higher is drawn later
  stackOrder() {
    return (this.tracked ? 2e6 : this.pinned ? 1e6 : 0) + this.depth;
  }

  // How big it is drawn. An icon is a character, which needs more room than a
  // dot of the same nominal width.
  get drawnWidth() {
    return this.icon ? this.width * 1.6 : this.width;
  }

  widthFx() {
    return (this.drawnWidth / 2 + 4) * this.map.invZoom;
  }
  outerBounds() {
    const size = this.widthFx();
    return {
      h1: this.h - size,
      h2: this.h + size,
      v1: this.v - size,
      v2: this.v + size,
    };
  }

  path() {
    const map = this.map;
    let w = this.width;

    if (this.shape === "circle") {
      return map.dotPath(this.clientX(), this.clientY(), w);
    } else if (this.shape === "square") {
      w *= 0.8; // Slightly decrease the size of squares to match circles
      return map.squarePath(this.clientX(), this.clientY(), w);
    } else if (this.shape === "triangle") {
      w *= 1.1;
      return map.trianglePath(this.clientX(), this.clientY(), w);
    } else if (this.shape === "star") {
      w *= 1.4;
      return map.pointyPolyPath(this.clientX(), this.clientY(), w, w / 2, 5);
    } else {
      return map.dotPath(this.clientX(), this.clientY(), w);
    }
  }

  draw() {
    const ctx = this.map.ctx;

    if (this.icon) {
      this.drawIcon(ctx);
    } else {
      ctx.fillStyle = this.color || "#00F";
      ctx.fill(this.path());
    }

    // A ring marks a point that has been pinned above the height ordering
    if (this.pinned) {
      ctx.strokeStyle = Settings.colors.label;
      ctx.lineWidth = 1.5;
      ctx.stroke(
        this.map.dotPath(this.clientX(), this.clientY(), this.drawnWidth * 1.6),
      );
    }
  }

  // Emoji bring their own colours and ignore the fill; anything else - a rune,
  // a letter, a symbol - takes the point's colour like the shapes do
  drawIcon(ctx) {
    ctx.save();
    ctx.fillStyle = this.color || "#00F";
    ctx.font = `${Math.round(this.drawnWidth)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", Arial`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(this.icon, this.clientX(), this.clientY());
    ctx.restore();
  }

  // Clear of whatever was drawn, which an icon makes wider than a dot
  get labelGap() {
    return Math.round(this.drawnWidth / 2) + 2;
  }

  // Coordinates sit under the name, quieter than it
  drawLabel(alpha = 1) {
    const ctx = this.map.ctx;

    ctx.fillStyle = Settings.colors.label;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    this.map.upright(ctx, this.clientX(), this.clientY(), (x, y) => {
      this.labelLines().forEach((line) => {
        ctx.font = line.font;
        ctx.globalAlpha = alpha * line.alpha;
        ctx.fillText(line.text, x + this.labelGap, y + line.dy);
      });
      ctx.globalAlpha = 1;
    });
  }
}

const GRAVE_ICON = "\u{1FAA6}";

const TRACKED_INSET = { top: 46, side: 4 };

// A tracked point's name and distance on a pill beside its edge arrow, pulled
// in toward the middle of the map and kept on the canvas whichever edge or
// corner the arrow is pinned to
function drawTrackedLabel(ctx, point, marker) {
  const map = Map.instance;
  const text = [point.name || "Unnamed", point.distanceText()].filter(Boolean).join(" · ");

  ctx.save();
  ctx.font = "bold 11px Arial";
  const width = ctx.measureText(text).width + 12;
  const height = 18;
  const centerX = marker.x - Math.cos(marker.angle) * (16 + width / 2);
  const centerY = marker.y - Math.sin(marker.angle) * (16 + height / 2);
  const left = clamp(centerX - width / 2, TRACKED_INSET.side, map.width - width - TRACKED_INSET.side);
  const top = clamp(centerY - height / 2, TRACKED_INSET.top, map.height - height - TRACKED_INSET.side);

  ctx.globalAlpha = 0.9;
  ctx.fillStyle = Settings.colors.background;
  ctx.strokeStyle = point.color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, 9);
  ctx.fill();
  ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.fillStyle = Settings.colors.label;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + 6, top + height / 2 + 1);
  ctx.restore();
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const rank = (item) => (item.tracked ? 3 : item.faded ? 0 : item.pinned ? 2 : 1);

const round = (val) =>
  val === null || val === undefined || val === "" ? null : Math.round(val);

// Perpendicular distance from a spot to the segment between two points
function distanceToSegment(h, v, from, to) {
  const dh = to.h - from.h;
  const dv = to.v - from.v;
  const lengthSquared = dh * dh + dv * dv;
  if (lengthSquared === 0) {
    return Math.hypot(h - from.h, v - from.v);
  }

  let t = ((h - from.h) * dh + (v - from.v) * dv) / lengthSquared;
  t = Math.max(0, Math.min(1, t));

  return Math.hypot(h - (from.h + t * dh), v - (from.v + t * dv));
}
