import Map from "pages/coord_maps/map";
import Point from "pages/coord_maps/point";
import Settings from "pages/coord_maps/settings";
import Toast from "components/toast";
import Labels from "pages/coord_maps/labels";
import fetchJson from "components/fetchJson";

// Another map laid over this one.
//
// The Nether is eight overworld blocks to one, so its coordinates are scaled
// into this map's space before anything is drawn. Overlaid points are shown
// but never touched - they belong to the other map.
export default class Overlay {
  static points = [];
  static source = null;
  static factor = 1;
  static autoFactor = 1;
  static #data = null;
  static #callbacks = [];

  // What the two maps' dimensions imply, and the reason to show alongside it.
  // A map that does not say which dimension it is gets no guess at all.
  static get suggestion() {
    const map = Map.instance;
    const source = Overlay.#data?.map;
    if (!source) {
      return { factor: 1, reason: "" };
    }
    if (!source.dimension || !map.dimension) {
      return { factor: 1, reason: "neither map says which dimension it is" };
    }
    if (source.dimension === map.dimension) {
      return { factor: 1, reason: `both ${map.dimension}` };
    }
    return {
      factor: (source.scale || 1) / (map.scale || 1),
      reason: `${source.dimension} into ${map.dimension}`,
    };
  }

  // Whatever was chosen by hand, if anything
  static get override() {
    const chosen = Number(Settings.get("overlayScale"));

    return Settings.get("overlayScale") && isFinite(chosen) && chosen > 0 ? chosen : null;
  }

  static get active() {
    return Overlay.points.length > 0 || Overlay.source !== null;
  }

  static restore(select) {
    const key = Settings.get("overlay");
    if (!key || !select) {
      return;
    }
    const option = [...select.options].find((entry) => entry.value === key);
    if (option) {
      select.value = key;
      Overlay.load(key, option.dataset.stateUrl);
    }
  }

  static clear() {
    Overlay.points = [];
    Overlay.source = null;
    Overlay.factor = 1;
    Overlay.autoFactor = 1;
    Overlay.#data = null;
    Settings.set("overlay", "");
    Settings.set("overlayScale", "");
    Overlay.#notify();
  }

  static load(key, stateUrl) {
    if (!key || !stateUrl) {
      return Overlay.clear();
    }
    // A scale chosen for one map means nothing for the next one
    if (Settings.get("overlay") !== key) {
      Settings.set("overlayScale", "");
    }
    Settings.set("overlay", key);

    return fetchJson(stateUrl, { method: "GET" })
      .then((data) => Overlay.adopt(data))
      .catch((error) => {
        console.error("[ERROR] Failed to load the overlay:", error);
        Toast.error(`Could not load that map. ${error.message}`);
        Overlay.clear();
      });
  }

  static adopt(data) {
    Overlay.#data = data;

    return Overlay.rebuild();
  }

  // Picking a scale by hand does not need the other map fetching again
  static setScale(value) {
    Settings.set("overlayScale", value);

    return Overlay.rebuild();
  }

  static rebuild() {
    const data = Overlay.#data;
    if (!data) {
      return [];
    }

    Overlay.source = data.map;
    Overlay.autoFactor = Overlay.suggestion.factor;
    Overlay.factor = Overlay.override === null ? Overlay.autoFactor : Overlay.override;

    Overlay.points = (data.points || []).map((attrs) => {
      const point = new Point({
        ...attrs,
        x: convert(attrs.x, Overlay.factor),
        // Height is the same in every dimension - only the ground scales
        y: attrs.y,
        z: convert(attrs.z, Overlay.factor),
      });
      point.overlay = { name: data.map.name, original: [attrs.x, attrs.y, attrs.z] };
      return point;
    });

    Overlay.#notify();
    return Overlay.points;
  }

  static find(id) {
    return Overlay.points.find((point) => point.id === Number(id));
  }

  static onChange(callback) {
    Overlay.#callbacks.push(callback);
    return callback;
  }

  static #notify() {
    Overlay.#callbacks.forEach((callback) => callback(Overlay));
  }

  // Above the shapes, below the points that actually belong to this map
  static draw() {
    if (Overlay.points.length === 0) {
      return;
    }
    const map = Map.instance;
    const ctx = map.ctx;

    ctx.save();
    ctx.globalAlpha = 0.45;

    Overlay.points.forEach((point) => {
      point.line_to_ids.forEach((id) => {
        const other = Overlay.find(id);
        if (!other) {
          return;
        }
        ctx.strokeStyle = point.color;
        ctx.lineWidth = 2;
        map.drawLine(
          map.fx(point.h),
          map.fv(point.v),
          map.fx(other.h),
          map.fv(other.v),
        );
      });
    });

    Overlay.points.forEach((point) => {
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

    ctx.restore();
  }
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
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = Settings.colors.label;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  map.upright(ctx, point.clientX(), point.clientY(), (x, y) => {
    if (point.name) {
      ctx.font = "11px Arial";
      ctx.fillText(point.name, x + 6, y + 4);
    }

    ctx.font = "9px Arial";
    ctx.fillText(point.coordsText(), x + 6, y + (point.name ? 15 : 4));
    ctx.fillText(
      `${point.overlay.name}: ${point.overlay.original
        .filter((value) => value !== null && value !== undefined)
        .map((value) => Math.round(value))
        .join(", ")}`,
      x + 6,
      y + (point.name ? 25 : 14),
    );
  });

  ctx.globalAlpha = 1;
}

function convert(value, factor) {
  return value === null || value === undefined ? value : value * factor;
}
