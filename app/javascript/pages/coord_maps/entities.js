import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";
import Labels from "pages/coord_maps/labels";
import Overlay, { sameMap } from "pages/coord_maps/overlay";
import { flatAngle } from "pages/coord_maps/bearing";
import { detailPairs } from "pages/coord_maps/detail";
import Here from "pages/coord_maps/here";
import { entityTags } from "pages/coord_maps/entity_tags";
import searchable, { found, hides, searchTerms } from "pages/coord_maps/searchable";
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
  static #alerter = null;
  static #terms = [];
  // For each watch, the ones it found in the last list, so only a newcomer
  // raises an alert
  static #spotted = new globalThis.Map();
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

    Entities.#checkWatches();
    Entities.#notify();
    return true;
  }

  // Entity searches to be told about: the moment one finds something it did
  // not find in the list before, an alert goes out. Kept with the settings,
  // so they outlast a reload, for the whole world rather than one map.
  static get watches() {
    return Settings.get("watches") || [];
  }

  static watchFor(text) {
    const watch = String(text || "").trim();
    if (!watch || Entities.watches.includes(watch)) {
      return;
    }
    Settings.set("watches", [...Entities.watches, watch]);
    Entities.#checkWatches();
  }

  static unwatch(watch) {
    Settings.set("watches", Entities.watches.filter((other) => other !== watch));
    Entities.#spotted.delete(watch);
  }

  // Where an alert goes to be passed on, to every page and to the game
  static connectAlerts(alerter) {
    Entities.#alerter = alerter;
  }

  // A page just opened, or a watch just added, finds whatever is already out
  // there. That is news to this page, and the server passes on only what has
  // not been said lately, so it is no news twice to anyone else.
  static #checkWatches() {
    if (!Entities.fresh) {
      return;
    }
    const spotted = new globalThis.Map();

    Entities.watches.forEach((watch) => {
      const terms = searchTerms(watch).map(parseTerm);
      const before = Entities.#spotted.get(watch) || new Set();
      const found = Entities.list.filter((entity) =>
        Entities.streamed(entity) && Entities.answers(entity, terms));
      const newcomers = found.filter((entity) => !before.has(entity.uuid));

      if (newcomers.length > 0) {
        Entities.#raise(watch, newcomers);
      }
      spotted.set(watch, new Set(found.map((entity) => entity.uuid)));
    });
    Entities.#spotted = spotted;
  }

  // Whether a watched search has found it
  static watched(entity) {
    return [...Entities.#spotted.values()].some((found) => found.has(entity.uuid));
  }

  // One alert for everything a list brought, about the nearest of them
  static #raise(watch, newcomers) {
    const [entity, ...others] = [...newcomers].sort((a, b) =>
      (across(a) ?? Infinity) - (across(b) ?? Infinity));
    const more = others.length > 0 ? ` · and ${others.length} more` : "";

    Entities.#alerter?.({
      watch,
      uuid:   entity.uuid,
      title:  Entities.title(entity),
      detail: `${Entities.whereabouts(entity)}${more}`,
    });
  }

  // Where it is, as an alert says it: "-120 45 310 · 34 blocks away · 6 below
  // you", or just the coordinates with nowhere of yours to measure from
  static whereabouts(entity) {
    const parts = [Entities.coordsText(entity)];
    const distance = across(entity);
    if (distance !== null) {
      parts.push(`${distance} blocks away`);
    }
    const rise = Entities.rise(entity);
    if (rise) {
      parts.push(`${Math.abs(rise)} ${rise > 0 ? "above" : "below"} you`);
    }
    return parts.join(" · ");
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
  // one can place them on
  static get shown() {
    if (!Entities.fresh) {
      return [];
    }
    return Entities.list.filter((entity) => Entities.streamed(entity) && Entities.place(entity));
  }

  // A list sent before a kind was turned off still has some of it in, and
  // stops showing it the moment it was asked to rather than a list later
  static streamed(entity) {
    return Entities.streams(Entities.kindOf(entity));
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

  // How far above you it is in whole blocks, the way the list writes heights;
  // below you is negative. Null when it is on another map, or either height
  // is unknown.
  static rise(entity) {
    const here = Here.state;
    if (here?.y == null || entity.y == null) {
      return null;
    }
    if (entity.map && here.map && !sameMap(entity.map, here.map)) {
      return null;
    }
    return Math.floor(entity.y) - Math.floor(here.y);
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
  // "y" is its height instead, and "~y" how far above or below you, either
  // way, as "<10" is across the ground - "~y<10" is within ten blocks of your
  // level. A sign on the number picks a side: "~y>+0" is above you, "~y<-20"
  // more than twenty below. A term can measure as often as it likes: "y<30" is
  // anything below Y 30, "~y>-5 ~y<10" anything from five blocks below you to
  // ten above, "hostile ~y=0" the ones on your level.
  // One starting with "!" leaves out whatever it finds, so "!zombi" is
  // everything but the zombies and "hostile, !creeper" every hostile mob bar one.
  // "player:alchemiblu" is that player, by name.
  //
  // Searching takes nothing off the map on its own: the ones that do not match
  // are faded the way a point nobody is filtering for is faded, so what is being
  // looked for stands out of everything around it rather than out of an empty
  // map. A part starting "!!" is the exception, and takes what it finds off.
  // "zombie, !!passive" makes the zombies stand out, fades the rest, and hides
  // the passive mobs altogether.
  static look(text) {
    Entities.#terms = searchTerms(text).map(parseTerm);
    Entities.#notify();
  }

  static get looking() {
    return Entities.#terms.length > 0;
  }

  // Whether any of the terms is measured from you, so moving changes what matches
  static get lookingFromYou() {
    return Entities.#terms.some((term) => term.conditions.length > 0);
  }

  static matches(entity) {
    return !Entities.looking || Entities.answers(entity, Entities.#terms);
  }

  // Whether an entity is found by a search already cut into its terms
  static answers(entity, terms) {
    return found(terms, Entities.#answering(entity));
  }

  static faded(entity) {
    return Entities.looking && !Entities.matches(entity);
  }

  // Taken off the map by a "!!" part of the search, rather than faded
  static hidden(entity) {
    return hides(Entities.#terms, Entities.#answering(entity));
  }

  // Whether one part of a search answers to it
  static #answering(entity) {
    const text = searchable([
      Entities.title(entity),
      Entities.describe(entity),
      Entities.detailsText(entity),
      Entities.coordsText(entity),
      Entities.tags(entity).join(" "),
    ].join(" "));

    return (term) => text.includes(term.text) && term.conditions.every((condition) => condition(entity));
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
    // Watching is asking to see it, so a "!!" never takes a watched one away
    const list = Entities.shown.filter((entity) =>
      Entities.drawn(entity) && (Entities.watched(entity) || !Entities.hidden(entity)));
    if (list.length === 0) {
      return;
    }

    // The faded ones first and the watched ones last, so the one being
    // looked for is the one drawn on top where two are standing in the same
    // place. Watching is asking to see it whatever the search is after.
    const fade = Settings.get("fade") / 100;
    const ordered = list
      .map((entity) => {
        const watched = Entities.watched(entity);
        return { entity, watched, faded: !watched && Entities.faded(entity) };
      })
      .sort((a, b) => standing(a) - standing(b));

    ctx.save();

    ordered.forEach(({ entity, watched, faded }) => {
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
        // One being watched for keeps its name like a tracked point does.
        // One the search found comes after the points it found, ahead of an
        // area's name and anything it did not find. Otherwise, after this
        // map's own points and before an overlaid map's: a mob wandering past
        // matters less than the places it is wandering past.
        Labels.add({
          priority: watched ? 0 : faded ? 8000 : Entities.looking ? 3000 : 7000,
          away:     Entities.distance(entity),
          height:   entity.y,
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

const COMPARISONS = {
  "<":  (value, limit) => value < limit,
  "<=": (value, limit) => value <= limit,
  ">":  (value, limit) => value > limit,
  ">=": (value, limit) => value >= limit,
  "=":  (value, limit) => value === limit,
};

// A measurement anywhere in a term: "<10" across the ground from you, "y<10"
// for height and "~y<10" for height from yours. The "y" has to stand on its
// own, so "donkey<10" is still a donkey closer than ten blocks rather than a
// "donke" below Y 10.
const MEASUREMENT = /(?:(?:^|\s)(~?)(y))?\s*(<=|>=|<|>|=)\s*([+-]?\d+(?:\.\d+)?)/g;

// Where it comes in the drawing order: faded, plain, then watched on top
const standing = ({ watched, faded }) => (watched ? 2 : faded ? 0 : 1);

// Its height in whole blocks, the way the list writes it
function height(entity) {
  return entity.y == null ? null : Math.floor(entity.y);
}

// Height from yours, which a bare number measures either way - "~y<10" is
// within ten blocks of your level, not anything below you however deep - and
// a signed one measures on its side: "+0" above you, "-20" below.
function relativeHeight(limit) {
  if (/^[+-]/.test(limit)) {
    return (entity) => Entities.rise(entity);
  }
  return (entity) => {
    const rise = Entities.rise(entity);
    return rise === null ? null : Math.abs(rise);
  };
}

// How far across the ground, in whole blocks the way the list writes it, so
// "10 blocks away" is never "<10"
function across(entity) {
  const distance = Entities.distance(entity);
  return distance === null ? null : Math.round(distance);
}

// "hostile ~y>-5 ~y<10" into the text to look for and the measurements it
// has to pass. Something that cannot be measured - on another map, or with
// nobody to measure from - is never near or far, so a term that measures
// never finds it.
function parseTerm({ text: term, exclude, hide }) {
  // "player:alchemiblu" is that player, by name, and nothing else
  const player = term.match(/^player:\s*(.+)$/);
  if (player) {
    const name = player[1].trim();
    const isThem = (entity) =>
      searchable(entity.type) === "player" && searchable(entity.name) === name;
    return { text: "", exclude, hide, conditions: [isThem] };
  }

  const conditions = [];
  const text = term.replace(MEASUREMENT, (_, relative, vertical, comparison, limit) => {
    const measure = !vertical ? across : relative ? relativeHeight(limit) : height;
    conditions.push((entity) => {
      const value = measure(entity);
      return value !== null && COMPARISONS[comparison](value, Number(limit));
    });
    return " ";
  });

  return { text: text.replace(/\s+/g, " ").trim(), exclude, hide, conditions };
}

function readStreaming() {
  try {
    return JSON.parse(canvas?.dataset.streaming || "null") || { mob: true };
  } catch {
    return { mob: true };
  }
}
