import Settings from "pages/coord_maps/settings";

// Points being kept an eye on: wherever the view goes, each keeps its name and
// how far it is from you on show, out at the edge when it is off screen.
//
// A view preference like hiding, kept per map, so it changes nothing for
// anyone else looking at the same one.
export default class Tracked {
  static #points = new Set();
  static #callbacks = [];

  static restore() {
    Tracked.#points = new Set(Settings.get("tracked") || []);
    Tracked.#notify();
  }

  static point(id) {
    return Tracked.#points.has(Number(id));
  }

  static togglePoint(id) {
    Tracked.setPoint(id, !Tracked.point(id));
  }

  static setPoint(id, on) {
    const key = Number(id);
    if (!key || Tracked.point(key) === on) {
      return;
    }
    on ? Tracked.#points.add(key) : Tracked.#points.delete(key);
    Settings.set("tracked", [...Tracked.#points]);
    Tracked.#notify();
  }

  static onChange(callback) {
    Tracked.#callbacks.push(callback);
    return callback;
  }

  static #notify() {
    Tracked.#callbacks.forEach((callback) => callback());
  }
}
