import fetchJson from "components/fetchJson";

const canvas = document.getElementById("coord-map");

// Things to say once in game, the next time a search finds something in this
// world. They belong to the world, not this page, so the game and every page
// share one list, and every change to it comes down the world's channel -
// including the game taking one away once it has said it.
export default class Reminders {
  static list = [];
  static #callbacks = [];

  static adopt(list) {
    if (!Array.isArray(list)) {
      return;
    }
    Reminders.list = list;
    Reminders.#callbacks.forEach((callback) => callback(list));
  }

  static add(search, message) {
    return fetchJson(Reminders.#url(), {
      method: "POST",
      body:   { reminder: { search, message } },
    }).then((data) => Reminders.adopt(data.reminders));
  }

  static remove(id) {
    return fetchJson(`${Reminders.#url()}/${id}`, { method: "DELETE" })
      .then((data) => Reminders.adopt(data.reminders));
  }

  static onChange(callback) {
    Reminders.#callbacks.push(callback);
    return callback;
  }

  static #url() {
    return `/map/${encodeURIComponent(canvas.dataset.world)}/reminders`;
  }
}
