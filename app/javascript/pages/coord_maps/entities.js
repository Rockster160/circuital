import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";
import Labels from "pages/coord_maps/labels";
import Overlay, { sameMap } from "pages/coord_maps/overlay";
import { flatAngle } from "pages/coord_maps/bearing";
import { detailPairs } from "pages/coord_maps/detail";
import Here from "pages/coord_maps/here";
import { entityTags } from "pages/coord_maps/entity_tags";
import searchable from "pages/coord_maps/searchable";
import fetchJson from "components/fetchJson";

const DEFAULT_COLOR = "#7fd1a6";
const SIZE = 9;
// Clear of the diamond and of the nose that sticks out of it when it is
// facing the same way the label runs
const LABEL_GAP = 14;
const STALE_AFTER = 30000;
// The kinds a sender can stream, each with the setting that says whether this
// page draws it
const SHOW_SETTING = { mob: "showMobs", item: "showItems", other: "showOther" };
const canvas = document.getElementById("coord-map");
// How long an older list is treated as one that overtook a newer one. Lists
// land out of order by milliseconds; a clock that has been put back stays
// back, and refusing everything it sends from then on would be a stream that
// silently never recovers.
const REORDER_WINDOW = 2000;

// Whatever is moving around the world right now - players, mobs, a villager
// at its post.
//
// Nothing here is edited, saved or undone: a list arrives, and it is the
// whole list, so anything missing from it has gone. Nothing arriving at all
// is the interesting case - a list nobody is keeping up to date is a picture
// of where things were, so after a while it comes off the map rather than
// quietly showing things that have long since wandered off.
export default class Entities {
  static list = [];
  static at = null;
  // How many lists have been taken. Nothing reads it but a test waiting for
  // one to land, which cannot watch the clock because a list may carry any
  // stamp at all - including one it has seen before.
  static received = 0;
  static staleAfter = STALE_AFTER;
  static reorderWindow = REORDER_WINDOW;
  static #seenAt = null;
  static #callbacks = [];
  static #wasFresh = false;
  static #sender = null;
  static #terms = [];
  static kinds = Object.keys(SHOW_SETTING);
  // Which kinds the world wants sent, as the page was drawn and then as the
  // world says whenever it changes
  static streaming = readStreaming();

  static adopt(payload) {
    const at = payload?.at ?? null;

    // Nothing is kept on the other side, so what arrives is only ever the
    // newest list somebody sent. Two of them can still land out of order
    // though, and the sender's own stamp is what says which is which - but
    // only for as long as that is the likely explanation. An older stamp
    // arriving long after is a sender whose clock has changed, not a message
    // that overtook another, and it is still the only news there is.
    if (at !== null && Entities.at !== null && at < Entities.at && Entities.overtaken) {
      return false;
    }

    Entities.list = payload?.entities || [];
    Entities.at = at;
    Entities.staleAfter = payload?.stale_after || STALE_AFTER;

    // How old it is, measured from when it turned up rather than from the
    // stamp on it: that stamp was written by the sender's clock, and it is
    // ours reading it back. A list is as fresh as the moment it arrived.
    Entities.#seenAt = at === null ? null : Date.now();
    Entities.#wasFresh = Entities.fresh;
    Entities.received += 1;

    Entities.#notify();
    return true;
  }

  // Whether what we are holding is new enough that something older than it
  // is better explained by the order they landed in than by the clock
  static get overtaken() {
    return Entities.#seenAt !== null && Date.now() - Entities.#seenAt < Entities.reorderWindow;
  }

  // Nothing is streaming, or nobody is listening any more
  static reset() {
    Entities.list = [];
    Entities.at = null;
    Entities.#seenAt = null;
    Entities.#wasFresh = false;
    Entities.#notify();
  }

  // Going stale is something that happens on its own, with nothing arriving
  // to announce it, so it is looked for rather than waited for. The canvas
  // redraws every frame and needs no telling; this is for everything else.
  static watch() {
    setInterval(() => {
      if (Entities.fresh === Entities.#wasFresh) {
        return;
      }
      Entities.#wasFresh = Entities.fresh;
      Entities.#notify();
    }, 1000);
  }

  // The socket, once it is open, so anything on the page can stream a list
  static connect(sender) {
    Entities.#sender = sender;
  }

  static push(entities, extra = {}) {
    if (!Entities.#sender) {
      return null;
    }
    return Entities.#sender({ at: Date.now(), entities, ...extra });
  }

  // How long ago the list was drawn up, in seconds
  static get age() {
    if (Entities.#seenAt === null) {
      return null;
    }
    return Math.max(0, (Date.now() - Entities.#seenAt) / 1000);
  }

  // Whether it is recent enough to be worth believing
  static get fresh() {
    return Entities.age !== null && Entities.age * 1000 < Entities.staleAfter;
  }

  // A sender that never says is sending mobs
  static kindOf(entity) {
    return SHOW_SETTING[entity.kind] ? entity.kind : "mob";
  }

  // Whether the world wants this kind sent at all
  static streams(kind) {
    return !!Entities.streaming[kind];
  }

  // Whether this page draws this kind on the map
  static shows(kind) {
    return Settings.get(SHOW_SETTING[kind]) !== false;
  }

  static drawn(entity) {
    return Entities.shows(Entities.kindOf(entity));
  }

  // Listened for at all: with nothing being streamed the socket is not even
  // opened, since there is nothing coming down it
  static get listening() {
    return Entities.kinds.some((kind) => Entities.streams(kind));
  }

  // The world's say, from the stream or from this page asking for a change
  static adoptStreaming(streaming) {
    if (!streaming) {
      return;
    }
    Entities.streaming = { ...Entities.streaming, ...streaming };
    Entities.#notify();
  }

  // Asks the world for a kind, or for it to stop. Taken as done straight away
  // so the box does not lag the click, and put back if the world says no.
  static stream(kind, wanted) {
    const before = Entities.streaming[kind];
    Entities.adoptStreaming({ [kind]: wanted });

    return fetchJson(`/map/${encodeURIComponent(canvas.dataset.world)}/streaming`, {
      method: "PATCH",
      body: { [kind]: wanted },
    })
      .then((data) => Entities.adoptStreaming(data.streaming))
      .catch((error) => {
        Entities.adoptStreaming({ [kind]: before });
        throw error;
      });
  }

  // Something has sent a list at some point, however long ago
  static get known() {
    return Entities.at !== null;
  }

  // The ones there are to show: a list still worth believing, on a map this
  // one can place them on, and close enough to you if that has been asked for
  static get shown() {
    if (!Entities.fresh) {
      return [];
    }
    return Entities.list.filter((entity) =>
      Entities.streamed(entity) && Entities.place(entity) && Entities.inReach(entity));
  }

  // A list sent before a kind was turned off still has some of it in, and
  // stops showing it the moment it was asked to rather than a list later
  static streamed(entity) {
    return Entities.streams(Entities.kindOf(entity));
  }

  // Ones that would be shown but for being too far from you, across the
  // ground or up and down
  static get outOfRange() {
    if (!Entities.fresh || !Entities.limited) {
      return 0;
    }
    return Entities.list.filter((entity) =>
      Entities.streamed(entity) && Entities.place(entity) && !Entities.inReach(entity)).length;
  }

  // Any limit on how far from you something may be
  static get limited() {
    const { below, above } = Entities.height;
    return !!Entities.range || below !== null || above !== null;
  }

  static inReach(entity) {
    return Entities.withinRange(entity) && Entities.withinHeight(entity);
  }

  // How far below and above you something may be and still be shown, in
  // blocks; null on either side for no limit. Zero is a limit: nothing below
  // you at all. Only a map with heights has any.
  static get height() {
    if (!Map.instance?.hasElevation) {
      return { below: null, above: null };
    }
    const limit = (key) => {
      const value = Settings.get(key);
      return value === null || value === "" || !(Number(value) >= 0) ? null : Number(value);
    };
    return { below: limit("entityBelow"), above: limit("entityAbove") };
  }

  // Measured from your height, so with no height to measure from there is no
  // limit to apply. Something on another map is at no height of yours, and
  // something whose height nobody sent cannot be said to be within it.
  static withinHeight(entity) {
    const { below, above } = Entities.height;
    const here = Here.state;
    if ((below === null && above === null) || !Here.known || here?.y == null) {
      return true;
    }
    if (entity.y == null || (entity.map && here.map && !sameMap(entity.map, here.map))) {
      return false;
    }

    const rise = Math.floor(entity.y) - Math.floor(here.y);
    return (below === null || rise >= -below) && (above === null || rise <= above);
  }

  // How far from you anything may be and still be shown, in blocks; null for
  // no limit
  static get range() {
    const range = Number(Settings.get("entityRange"));
    return range > 0 ? range : null;
  }

  // Measured from where you are, so with nowhere to measure from there is no
  // limit to apply. Something on another map is not near you at all.
  static withinRange(entity) {
    const range = Entities.range;
    if (!range || !Here.known) {
      return true;
    }
    const distance = Entities.distance(entity);
    return distance !== null && distance <= range;
  }

  // How far it is from you across the ground, in the blocks of the map you are
  // both on. Null when it is on another map, or nobody knows where you are.
  static distance(entity) {
    const here = Here.state;
    if (!here || (entity.map && here.map && !sameMap(entity.map, here.map))) {
      return null;
    }
    const axes = Map.instance.axes === "xy" ? ["x", "y"] : ["x", "z"];

    return Math.hypot(...axes.map((axis) => (entity[axis] || 0) - (here[axis] || 0)));
  }

  // What kind of thing it is - hostile, undead, player - beyond its own type
  static tags(entity) {
    return entityTags(entity);
  }

  // What the list is being searched for. Commas separate several things to
  // look for at once - "zombie, skeleton" - and anything matching any of them
  // is found. Each can also say how far from you - "hostile<10" is a hostile
  // mob closer than ten blocks, and "<10" on its own is anything that close -
  // so "hostile<10, slime" is every slime and only the hostile mobs nearby.
  //
  // Searching takes nothing off the map: the ones that do not match are faded
  // the way a point nobody is filtering for is faded, so what is being looked
  // for stands out of everything around it rather than out of an empty map.
  static look(text) {
    Entities.#terms = searchable(text)
      .split(",")
      .map(parseTerm)
      .filter(Boolean);
    Entities.#notify();
  }

  static get looking() {
    return Entities.#terms.length > 0;
  }

  // Whether any of the terms is measured from you, so moving changes what matches
  static get lookingByDistance() {
    return Entities.#terms.some((term) => term.within);
  }

  static matches(entity) {
    if (!Entities.looking) {
      return true;
    }

    const text = searchable([
      Entities.title(entity),
      Entities.describe(entity),
      Entities.detailsText(entity),
      Entities.coordsText(entity),
      Entities.tags(entity).join(" "),
    ].join(" "));

    return Entities.#terms.some((term) =>
      text.includes(term.text) && (!term.within || term.within(Entities.distance(entity))));
  }

  static faded(entity) {
    return Entities.looking && !Entities.matches(entity);
  }

  static onChange(callback) {
    Entities.#callbacks.push(callback);
    return callback;
  }

  // Where it lands in the plane on screen, scaled the same way a position is
  // when it is really on a map laid over this one
  static place(entity) {
    const factor = Overlay.factorFor(entity.map);
    if (factor === null) {
      return null;
    }

    return Map.instance.planeFor(entity, factor);
  }

  static elsewhere(entity) {
    return !!entity.map && !sameMap(entity.map, Map.instance?.name);
  }

  // Its own coordinates, on whatever map it is actually on
  static coordsText(entity) {
    const map = Map.instance;
    const parts = map.hasElevation
      ? [entity.x, entity.y, entity.z]
      : [entity.x, entity[map.verticalAxis]];

    return parts.map((part) => (part == null ? "~" : Math.round(part))).join(" ");
  }

  // What it is, in as many words as it has - "villager · Librarian"
  static describe(entity) {
    return [entity.type, entity.job].filter(Boolean).join(" · ");
  }

  // Whatever else the sender thought worth saying - health, level, whether it
  // is a baby. Nothing here is known in advance, so it is shown as it came.
  // An item's count is already in its title, as Diamond ×3
  static details(entity) {
    const pairs = detailPairs(entity.details);
    if (Entities.kindOf(entity) !== "item") {
      return pairs;
    }
    return pairs.filter(([key]) => key.toLowerCase() !== "count");
  }

  static detailsText(entity) {
    return Entities.details(entity)
      .map(([key, text]) => `${key} ${text}`)
      .join(" · ");
  }

  // The one thing worth reading off the map at a glance, whatever else came
  // with it. Sent under whatever casing the sender writes.
  static health(entity) {
    const found = Entities.details(entity).find(([key]) => key.toLowerCase() === "health");

    return found ? found[1] : null;
  }

  // Named if it has one, and what it is if it does not - a nameless mob is
  // still a zombie, which is the useful half of what there is to say about it
  static title(entity) {
    const title = entity.name || entity.type || "Entity";
    const count = Entities.kindOf(entity) === "item" ? Number(entity.details?.count) : 0;

    return count > 1 ? `${title} \u00d7${count}` : title;
  }

  // What is left to say once the title has said its piece. An unnamed mob is
  // already titled with its type, so repeating it underneath tells you
  // nothing you cannot see.
  // An item is always named after what it is, so "item" says nothing more.
  static subtitle(entity) {
    if (Entities.kindOf(entity) === "item") {
      return "";
    }
    return entity.name ? Entities.describe(entity) : entity.job || "";
  }

  static color(entity) {
    return entity.color || DEFAULT_COLOR;
  }

  // Above the points, below where you are - you are the one thing on the map
  // that should never be covered up
  static draw() {
    const map = Map.instance;
    const ctx = map.ctx;
    const list = Entities.shown.filter((entity) => Entities.drawn(entity));
    if (Entities.kinds.some((kind) => Entities.streams(kind) && Entities.shows(kind))) {
      drawRange(map, ctx);
    }
    if (list.length === 0) {
      return;
    }

    // The faded ones first, so the one being searched for is the one drawn
    // on top where two of them are standing in the same place
    const fade = Settings.get("fade") / 100;
    const ordered = list
      .map((entity) => ({ entity, faded: Entities.faded(entity) }))
      .sort((a, b) => Number(b.faded) - Number(a.faded));

    ctx.save();

    ordered.forEach(({ entity, faded }, index) => {
      // Faded all the way down is the fade slider set to hidden, and a marker
      // nobody can see should not be holding a label's worth of room either
      const alpha = faded ? fade : Entities.elsewhere(entity) ? 0.5 : 1;
      if (alpha === 0) {
        return;
      }

      const [h, v] = Entities.place(entity);
      const [x, y] = [map.fx(h), map.fv(v)];

      ctx.globalAlpha = alpha;
      drawMarker(ctx, entity, x, y);

      const box = labelBox(map, ctx, entity, x, y);
      if (box) {
        // After this map's own points, before an overlaid map's: a mob
        // wandering past matters less than the places it is wandering past.
        // One nobody is looking for gives up its name to one who is.
        Labels.add({
          priority: (faded ? 8000 : 7000) + index,
          box,
          draw: () => drawLabel(map, ctx, entity, x, y, alpha),
        });
      }
    });

    ctx.restore();
  }

  // Centre on one, the way clicking a point in the list does
  static jump(entity) {
    const place = Entities.place(entity);
    if (!place) {
      return false;
    }

    Map.panTo(place[0], place[1]);
    return true;
  }

  static #notify() {
    Entities.#callbacks.forEach((callback) => callback(Entities.list));
  }
}

// A diamond, so nothing streamed is ever mistaken for a place somebody put
// there on purpose, with a nose showing which way it is looking. A dropped
// item is a small square and anything else a small circle, so an item finder
// reads apart from the mobs walking over it.
function drawMarker(ctx, entity, x, y) {
  const angle = flatAngle(entity.yaw);
  const half = SIZE / 2;

  ctx.save();
  ctx.translate(x, y);

  if (angle !== null) {
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half + 6, 0);
    ctx.strokeStyle = Entities.color(entity);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  outline(ctx, Entities.kindOf(entity), half);

  // Outlined in the background, so it stays legible over anything underneath
  ctx.strokeStyle = Settings.colors.background;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = Entities.color(entity);
  ctx.fill();

  ctx.restore();
}

function outline(ctx, kind, half) {
  ctx.beginPath();
  if (kind === "item") {
    const side = half * 0.75;
    ctx.rect(-side, -side, side * 2, side * 2);
    return;
  }
  if (kind === "other") {
    ctx.arc(0, 0, half * 0.7, 0, Math.PI * 2);
    return;
  }
  ctx.moveTo(0, -half);
  ctx.lineTo(half, 0);
  ctx.lineTo(0, half);
  ctx.lineTo(-half, 0);
  ctx.closePath();
}

// What it is called, how high it is and how it is doing, and nothing else.
// The height matters because a top down map stacks a cave under a hillside.
//
// One short line rather than everything known about it: a label that would
// land on top of one already written is dropped, so a long one costs its
// neighbours theirs. The rest of what the sender said is in the list, where
// there is room to read it.
function labelText(entity) {
  const health = Entities.health(entity);
  const parts = [Entities.title(entity)];

  if (entity.y !== null && entity.y !== undefined) {
    parts.push(`Y: ${Math.round(entity.y)}`);
  }
  if (health !== null) {
    parts.push(`\u2665 ${health}`);
  }
  return parts.join(" ");
}

function labelBox(map, ctx, entity, x, y) {
  const [sx, sy] = map.rotateScreen(x, y);

  ctx.font = "11px Arial";

  return {
    x: sx + LABEL_GAP,
    y: sy - 6,
    width: ctx.measureText(labelText(entity)).width + 2,
    height: 15,
  };
}

function drawLabel(map, ctx, entity, x, y, alpha = 1) {
  ctx.fillStyle = Settings.colors.label;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = "11px Arial";

  map.upright(ctx, x, y, (lx, ly) => {
    ctx.globalAlpha = alpha;
    ctx.fillText(labelText(entity), lx + LABEL_GAP, ly + 4);
    ctx.globalAlpha = 1;
  });
}

// How far the list reaches, as a ring around you on the map. Only from above:
// looking from the side, a circle on the ground is a line.
function drawRange(map, ctx) {
  const range = Entities.range;
  const place = Here.plane();
  if (!range || !place || map.plane !== map.defaultPlane) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = Settings.colors.label;
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(map.fx(place[0]), map.fv(place[1]), range * Here.factor * map.zoom, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

const COMPARISONS = {
  "<":  (distance, limit) => distance < limit,
  "<=": (distance, limit) => distance <= limit,
  ">":  (distance, limit) => distance > limit,
  ">=": (distance, limit) => distance >= limit,
};

// "hostile<10" into what to look for and how far away it may be. Something
// with no known distance - on another map, or with nobody to measure from -
// is never near or far, so a term that asks how far never finds it. Whole
// blocks, the way the list writes it, so "10 blocks away" is never "<10".
function parseTerm(raw) {
  const term = raw.trim();
  const found = term.match(/^(.*?)\s*(<=|>=|<|>)\s*(\d+(?:\.\d+)?)$/);
  if (!found) {
    return term ? { text: term } : null;
  }

  const [, text, comparison, limit] = found;
  return {
    text:   text.trim(),
    within: (distance) =>
      distance !== null && COMPARISONS[comparison](Math.round(distance), Number(limit)),
  };
}

function readStreaming() {
  try {
    return JSON.parse(canvas?.dataset.streaming || "null") || { mob: true };
  } catch {
    return { mob: true };
  }
}
