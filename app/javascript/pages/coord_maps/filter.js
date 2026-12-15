import Settings from "pages/coord_maps/settings";
import searchable, { found, hides, searchTerms } from "pages/coord_maps/searchable";

// Which tags are currently being looked for, and what the points search is
// looking for.
//
// Filtering removes nothing from the map on its own: points that do not match
// are drawn faded and underneath, so the shape of the world is still readable
// while the matches stand out. Only a "!!" in the search takes a point away.
export default class Filter {
  static #active = new Set();
  static #terms = [];
  static #callbacks = [];

  static search(text) {
    Filter.#terms = searchTerms(text);
  }

  static get searching() {
    return Filter.#terms.length > 0;
  }

  // Whether the points search finds it: by name, tag, notes or coordinates
  static found(point) {
    const said = [point.name, point.tags.join(" "), point.notes, point.copyText()];
    return Filter.answers(said.join(" "));
  }

  // The same search, over whatever text something else is known by
  static answers(text) {
    const haystack = searchable(text);
    return found(Filter.#terms, (term) => haystack.includes(term.text));
  }

  // Taken off the map by a "!!" part of the points search, rather than faded
  static hides(point) {
    const haystack = searchable([point.name, point.tags.join(" "), point.notes, point.copyText()].join(" "));
    return hides(Filter.#terms, (term) => haystack.includes(term.text));
  }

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

  // A point nobody is filtering or searching for is dimmed rather than hidden
  static faded(point) {
    return (Filter.any && !Filter.matches(point)) || (Filter.searching && !Filter.found(point));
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
