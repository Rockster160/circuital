import consumer from "channels/consumer";
import Map from "pages/coord_maps/map";
import Point from "pages/coord_maps/point";
import Settings from "pages/coord_maps/settings";
import Labels from "pages/coord_maps/labels";

const COLOR_ALPHA = 0.45;

// Names are compared however they were written
export const sameMap = (a, b) =>
  !!a && !!b && String(a).toLowerCase().replace(/\W+/g, "-") === String(b).toLowerCase().replace(/\W+/g, "-");

// Other maps of this world, laid over this one.
//
// Each keeps a subscription of its own, so its points, lines, colours and
// names follow along as they change rather than being a snapshot taken once.
//
// Coordinates are scaled by the two maps' scales, and since every scale in a
// world is measured against that world's default map, there is nothing to work
// out and nothing to override.
export default class Overlay {
  static entries = [];
  static #callbacks = [];

  static get active() {
    return Overlay.entries.length > 0;
  }

  // What something on one of the world's maps has to be scaled by to land on
  // this one - 1 if it is already on this map, the overlaid map's own factor
  // if it is on one of those, and null if it cannot be shown here at all.
  // Saying nothing means this map, since that is the only one being looked at.
  static factorFor(name) {
    const here = Map.instance;
    if (!name || sameMap(name, here?.name)) {
      return 1;
    }

    return Overlay.entries.find((entry) => sameMap(name, entry.name))?.factor ?? null;
  }

  static showing(slug) {
    return Overlay.entries.some((entry) => entry.slug === slug);
  }

  static onChange(callback) {
    Overlay.#callbacks.push(callback);
    return callback;
  }

  static restore() {
    (Settings.get("overlays") || []).forEach((slug) => Overlay.add(slug));
  }

  // Switched by hand, which is the only thing that counts as this map's own choice
  static toggle(slug) {
    Settings.set("overlaysChosen", true);
    Overlay.showing(slug) ? Overlay.remove(slug) : Overlay.add(slug);
  }

  static add(slug) {
    // A map is never laid over itself
    if (!slug || Overlay.showing(slug) || slug === Map.instance?.key) {
      return;
    }
    const entry = { slug, name: slug, factor: 1, points: [] };

    // Told apart from the page's own subscription to the same map. Swapping
    // maps drops one and opens the other in the same moment, and the server
    // ignores a subscription it thinks it already has.
    entry.subscription = consumer.subscriptions.create(
      { channel: "MapChannel", coord_map_id: slug, underneath: true },
      { received: (data) => Overlay.receive(entry, data) },
    );

    Overlay.entries.push(entry);
    Overlay.settle();
  }

  static remove(slug) {
    const index = Overlay.entries.findIndex((entry) => entry.slug === slug);
    if (index < 0) {
      return;
    }

    Overlay.entries[index].subscription?.unsubscribe();
    Overlay.entries.splice(index, 1);
    Overlay.settle();
  }

  // Stops listening without touching what is saved, for when the page moves
  // to another map and the one it is leaving should keep its own list
  static drop() {
    Overlay.entries.forEach((entry) => entry.subscription?.unsubscribe());
    Overlay.entries = [];
  }

  static clear() {
    [...Overlay.entries].forEach((entry) => Overlay.remove(entry.slug));
  }

  // Everything that map has, converted into this one's space
  static receive(entry, data) {
    const here = Map.instance;

    entry.name = data.map.name;
    entry.factor = (data.map.scale || 1) / (here.scale || 1);
    entry.points = (data.points || []).map((attrs) => {
      const point = new Point({
        ...attrs,
        x: convert(attrs.x, entry.factor),
        // Only the ground is scaled between maps, never the height
        y: attrs.y,
        z: convert(attrs.z, entry.factor),
      });
      point.overlay = {
        name: entry.name,
        slug: entry.slug,
        factor: entry.factor,
        original: [attrs.x, attrs.y, attrs.z],
      };
      return point;
    });

    Overlay.notify();
  }

  static findPoint(id) {
    for (const entry of Overlay.entries) {
      const point = entry.points.find((other) => other.id === Number(id));
      if (point) {
        return point;
      }
    }
    return null;
  }

  static points() {
    return Overlay.entries.flatMap((entry) => entry.points);
  }

  static pointsOn(slug) {
    return Overlay.entries.find((entry) => entry.slug === slug)?.points || [];
  }

  // This map's own points are drawn on top, so they are asked first and this is
  // only what is left underneath them
  static pointAt(h, v) {
    const hits = Overlay.points().filter((point) => {
      const { h1, h2, v1, v2 } = point.outerBounds();
      return h >= h1 && h <= h2 && v >= v1 && v <= v2;
    });

    return hits.sort((a, b) => a.stackOrder() - b.stackOrder()).pop() || null;
  }

  // One being dragged out of an overlaid point belongs on that point's map, and
  // has no position of its own there until it is saved
  static addPoint(data) {
    const entry = Overlay.entries.find((other) => other.slug === data.overlay.slug);
    const point = new Point(data);
    point.overlay = { ...data.overlay, original: [null, null, null] };
    entry?.points.push(point);
    return point;
  }

  // A coordinate on this map, in the numbers one of the overlaid maps uses
  static toSource(entry, value) {
    return Math.floor(value / entry.factor);
  }

  // The ones counting differently enough to be worth writing out
  static conversions() {
    return Overlay.entries.filter((entry) => entry.factor !== 1);
  }

  static settle() {
    Settings.set("overlays", Overlay.entries.map((entry) => entry.slug));
    Overlay.notify();
  }

  static notify() {
    Overlay.#callbacks.forEach((callback) => callback(Overlay.entries));
  }

  // Above the shapes, below the points that actually belong to this map
  static draw() {
    if (!Overlay.active) {
      return;
    }
    const map = Map.instance;
    const ctx = map.ctx;

    ctx.save();
    ctx.globalAlpha = COLOR_ALPHA;

    Overlay.entries.forEach((entry) => drawEntry(map, ctx, entry));

    ctx.restore();
  }
}

function drawEntry(map, ctx, entry) {
  const find = (id) => entry.points.find((point) => point.id === Number(id));

  entry.points.forEach((point) => {
    point.line_to_ids.forEach((id) => {
      const other = find(id);
      if (!other) {
        return;
      }
      ctx.strokeStyle = point.color;
      ctx.lineWidth = 2;
      map.drawLine(map.fx(point.h), map.fv(point.v), map.fx(other.h), map.fv(other.v));
    });
  });

  entry.points.forEach((point) => {
    point.draw();

    // A dashed ring, so an overlaid point is never mistaken for one of yours
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = Settings.colors.label;
    ctx.lineWidth = 1;
    ctx.stroke(map.dotPath(point.clientX(), point.clientY(), point.width * 2));
    ctx.setLineDash([]);

    const box = labelBox(map, ctx, point);
    if (box) {
      // Last in the queue: this map's own points matter more
      Labels.add({ priority: 9000, box, draw: () => drawLabel(map, ctx, point) });
    }
  });
}

function labelLines(point) {
  return [
    point.name,
    point.coordsText(),
    `${point.overlay.name}: ${point.overlay.original
      .filter((value) => value !== null && value !== undefined)
      .map((value) => Math.round(value))
      .join(", ")}`,
  ].filter(Boolean);
}

function labelBox(map, ctx, point) {
  const lines = labelLines(point);
  const [sx, sy] = map.screen(point.h, point.v);

  ctx.font = "11px Arial";
  const width = Math.max(...lines.map((text) => ctx.measureText(text).width));

  return { x: sx + 5, y: sy - 6, width: width + 2, height: 10 * lines.length + 8 };
}

// Both sets of coordinates: where it lands here, and where it really is
function drawLabel(map, ctx, point) {
  ctx.globalAlpha = COLOR_ALPHA;
  ctx.fillStyle = Settings.colors.label;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  map.upright(ctx, point.clientX(), point.clientY(), (x, y) => {
    const [name, coords, source] = labelLines(point);

    ctx.font = "11px Arial";
    if (point.name) {
      ctx.fillText(name, x + 6, y + 4);
    }

    ctx.font = "9px Arial";
    ctx.fillText(point.name ? coords : name, x + 6, y + (point.name ? 15 : 4));
    ctx.fillText(point.name ? source : coords, x + 6, y + (point.name ? 25 : 14));
  });

  ctx.globalAlpha = 1;
}

function convert(value, factor) {
  return value === null || value === undefined ? value : value * factor;
}
