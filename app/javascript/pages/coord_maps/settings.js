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
  gridLabels: true,
  gridStep: "decimal",
  pointOrder: "name",
  rememberView: true,
  plane: null,
  overlay: "",
  view: null,
  tags: [],
};

export default class Settings {
  static #values = { ...DEFAULTS };
  static #key = "coord-map";
  static #callbacks = [];

  static load(mapKey) {
    Settings.#key = `coord-map:${mapKey || "default"}`;
    try {
      const stored = JSON.parse(localStorage.getItem(Settings.#key) || "{}");
      Settings.#values = { ...DEFAULTS, ...stored };
    } catch {
      Settings.#values = { ...DEFAULTS };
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
    Settings.#values = { ...DEFAULTS };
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
      localStorage.setItem(Settings.#key, JSON.stringify(Settings.#values));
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
