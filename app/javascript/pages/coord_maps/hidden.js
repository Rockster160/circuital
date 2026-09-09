import Settings from "pages/coord_maps/settings";

// Things taken off the map without being deleted.
//
// A view preference, kept with the rest of them, so hiding half a busy map to
// see the other half costs nothing and changes nothing for anyone else.
export default class Hidden {
  static #points = new Set();
  static #shapes = new Set();
  static #callbacks = [];

  static restore() {
    const stored = Settings.get("hidden") || {};

    Hidden.#points = new Set(stored.points || []);
    Hidden.#shapes = new Set(stored.shapes || []);
    Hidden.#notify();
  }

  static point(id) {
    return Hidden.#points.has(Number(id));
  }

  static shape(id) {
    return Hidden.#shapes.has(Number(id));
  }

  static togglePoint(id) {
    Hidden.#flip(Hidden.#points, id);
  }

  static toggleShape(id) {
    Hidden.#flip(Hidden.#shapes, id);
  }

  static get count() {
    return Hidden.#points.size + Hidden.#shapes.size;
  }

  static showAll() {
    Hidden.#points.clear();
    Hidden.#shapes.clear();
    Hidden.#persist();
  }

  static onChange(callback) {
    Hidden.#callbacks.push(callback);
    return callback;
  }

  static #flip(set, id) {
    const key = Number(id);
    set.has(key) ? set.delete(key) : set.add(key);
    Hidden.#persist();
  }

  static #persist() {
    Settings.set("hidden", {
      points: [...Hidden.#points],
      shapes: [...Hidden.#shapes],
    });
    Hidden.#notify();
  }

  static #notify() {
    Hidden.#callbacks.forEach((callback) => callback(Hidden.count));
  }
}
