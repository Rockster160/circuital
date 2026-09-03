import Settings from "pages/coord_maps/settings";

// Which tags are currently being looked for.
//
// Filtering never removes anything from the map: points that do not match are
// drawn faded and underneath, so the shape of the world is still readable while
// the matches stand out.
export default class Filter {
  static #active = new Set();
  static #callbacks = [];

  static restore() {
    Filter.#active = new Set(Settings.get("tags") || []);
    Filter.#notify();
  }

  static get active() {
    return [...Filter.#active];
  }

  static get any() {
    return Filter.#active.size > 0;
  }

  static has(tag) {
    return Filter.#active.has(tag);
  }

  static toggle(tag) {
    Filter.#active.has(tag) ? Filter.#active.delete(tag) : Filter.#active.add(tag);
    Filter.#persist();
  }

  static clear() {
    Filter.#active.clear();
    Filter.#persist();
  }

  static matches(point) {
    if (!Filter.any) {
      return true;
    }
    return point.tags.some((tag) => Filter.#active.has(tag));
  }

  // A point nobody is filtering for is dimmed rather than hidden
  static faded(point) {
    return Filter.any && !Filter.matches(point);
  }

  static onChange(callback) {
    Filter.#callbacks.push(callback);
    return callback;
  }

  static #persist() {
    Settings.set("tags", Filter.active);
    Filter.#notify();
  }

  static #notify() {
    Filter.#callbacks.forEach((callback) => callback(Filter.active));
  }
}
