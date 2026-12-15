// Per-map view preferences.
//
// These live in localStorage rather than on the map record: they are about how
// one person wants to look at the map, not about the map itself.
const THEMES = {
  dark: {
    background: "#12161c",
    grid: "#2a3340",
    axis: "#4a5a6e",
    label: "#c7d1dd",
  },
  light: {
    background: "#f2f4f7",
    grid: "#d5dae1",
    axis: "#98a4b2",
    label: "#39424e",
  },
  paper: {
    background: "#efe6d2",
    grid: "#ddd0b3",
    axis: "#b8a382",
    label: "#5a4932",
  },
};

const DEFAULTS = {
  theme: "dark",
  background: THEMES.dark.background,
  grid: THEMES.dark.grid,
  label: THEMES.dark.label,
  fade: 15,
  coords: true,
  edgeMarkers: true,
  compass: true,
  showMobs: true,
  showItems: true,
  showOther: true,
  gridLabels: true,
  gridStep: "decimal",
  pointOrder: "name",
  followDimension: true,
  followHere: false,
  followHerePan: false,
  rememberView: true,
  plane: null,
  overlays: [],
  // Set once someone here has switched a map on or off over this one themselves
  overlaysChosen: false,
  view: null,
  tags: [],
  hidden: { points: [], shapes: [] },
  tracked: [],
  // Entity searches to be told about the moment something turns up for one
  watches: [],
};

// What belongs to one map's own ground: where it was left, which of its points
// are taken off, and what is laid over it. Everything else is how you like to
// look at a map, which stays as it is going between a world's maps.
const PER_MAP = ["overlays", "overlaysChosen", "view", "hidden", "tracked"];

const perMap = (key) => PER_MAP.includes(key);

function pick(values, keep) {
  return Object.fromEntries(Object.entries(values || {}).filter(([key]) => keep(key)));
}

function read(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || "null");
    return stored && typeof stored === "object" ? stored : null;
  } catch {
    return null;
  }
}

export default class Settings {
  static #values = { ...DEFAULTS };
  // What this map starts from, before anyone here has chosen anything
  static #defaults = { ...DEFAULTS };
  static #key = "coord-map";
  static #worldKey = null;
  static #callbacks = [];

  // Settings are kept against the map's id, which never changes. Older ones
  // were kept against its address, so anything found under a name the map used
  // to answer to is adopted and written back under the id - renaming a map
  // costs you nothing.
  //
  // The map itself can say how it should first look - a grid, which maps lie
  // over it - and that fills in whatever this browser has never set.
  //
  // All but the few that are about one map's own ground are kept against the
  // world instead, so swapping maps leaves them alone. A world with nothing of
  // its own yet starts from what this map had, from before they moved there.
  static load(candidates, mapDefaults = {}, world = null) {
    const keys = [].concat(candidates).filter(Boolean).map((name) => `coord-map:${name}`);
    Settings.#key = keys[0] || "coord-map:default";
    Settings.#worldKey = world ? `coord-map-world:${world}` : null;

    const stored = keys.map(read).find(Boolean);
    const shared = (Settings.#worldKey && read(Settings.#worldKey)) || stored;
    Settings.#defaults = { ...DEFAULTS, ...mapDefaults };
    Settings.#values = {
      ...Settings.#defaults,
      ...pick(shared, (key) => !perMap(key)),
      ...pick(stored, perMap),
    };

    if (stored || shared) {
      Settings.save();
    }
    Settings.#notify();
    return Settings.#values;
  }

  static get all() {
    return Settings.#values;
  }

  static get(key) {
    return Settings.#values[key];
  }

  static set(key, value) {
    if (Settings.#values[key] === value) {
      return value;
    }
    Settings.#values[key] = value;
    Settings.save();
    Settings.#notify();
    return value;
  }

  // Picking a colour by hand means the named themes no longer describe what is
  // on screen, so the theme follows the colours rather than fighting them.
  static setColor(key, value) {
    Settings.#values[key] = value;
    Settings.#values.theme = "custom";
    Settings.save();
    Settings.#notify();
  }

  static applyTheme(name) {
    const theme = THEMES[name];
    if (theme) {
      Object.assign(Settings.#values, theme);
    }
    Settings.#values.theme = name;
    Settings.save();
    Settings.#notify();
  }

  static reset() {
    Settings.#values = { ...Settings.#defaults };
    Settings.save();
    Settings.#notify();
  }

  static get colors() {
    const { background, grid, label } = Settings.#values;
    const theme = THEMES[Settings.#values.theme];
    return {
      background,
      grid,
      label,
      axis: theme ? theme.axis : grid,
    };
  }

  // The view is written on every pan and zoom, so it skips the change
  // notification that would otherwise redraw the panels each frame.
  static saveView(view) {
    Settings.#values.view = view;
    Settings.save();
  }

  static save() {
    try {
      if (!Settings.#worldKey) {
        localStorage.setItem(Settings.#key, JSON.stringify(Settings.#values));
        return;
      }
      localStorage.setItem(Settings.#key, JSON.stringify(pick(Settings.#values, perMap)));
      localStorage.setItem(Settings.#worldKey, JSON.stringify(pick(Settings.#values, (key) => !perMap(key))));
    } catch {
      // Private browsing, a full quota - not worth interrupting the map for
    }
  }

  static onChange(callback) {
    Settings.#callbacks.push(callback);
    return callback;
  }

  static #notify() {
    Settings.#callbacks.forEach((callback) => callback(Settings.#values));
  }

  static get themes() {
    return Object.keys(THEMES);
  }
}
