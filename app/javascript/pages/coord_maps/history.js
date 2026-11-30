import Point from "pages/coord_maps/point";

// Undo and redo for map edits.
//
// Every entry knows how to reverse itself by issuing the opposite request. The
// server broadcasts the result back over the map channel, so the canvas redraws
// itself from the reversed state rather than us patching it locally.
export default class History {
  static #undos = [];
  static #redos = [];
  static #pending = null;
  static #callbacks = [];
  static limit = 50;

  static record(entry) {
    History.#undos.push(entry);
    if (History.#undos.length > History.limit) {
      History.#undos.shift();
    }
    // A fresh edit is a new branch - anything that was undone is gone
    History.#redos = [];
    History.#notify();
    return entry;
  }

  // Points that come back to life get a new id from the server, so entries that
  // resurrect one keep a ref that is refreshed every time it is recreated.
  static recordCreate(label, point) {
    const ref = { id: point.id };
    const attrs = point.attrs();

    return History.record({
      label,
      undo: () => Point.remove(ref.id),
      redo: () => History.createInto(ref, attrs),
    });
  }

  static recordDelete(point) {
    const ref = { id: point.id };
    const attrs = point.attrs();

    return History.record({
      label: `delete ${point.name || "point"}`,
      undo: () => History.createInto(ref, attrs),
      redo: () => Point.remove(ref.id),
    });
  }

  static createInto(ref, attrs) {
    History.#pending = { ref };

    // The response carries the new id, so hitting redo straight after undo does
    // not have to wait for the broadcast to make its way back.
    return Point.post(attrs).then((data) => {
      if (data && data.id) {
        ref.id = data.id;
        History.#pending = null;
      }
      return data;
    });
  }

  // A create has no id to undo until the server has assigned one
  static expectCreate(label) {
    History.#pending = { label };
  }

  static forgetCreate() {
    History.#pending = null;
  }

  static noteCreated(point) {
    if (!History.#pending || !point) {
      return;
    }
    const pending = History.#pending;
    History.#pending = null;

    if (pending.ref) {
      pending.ref.id = point.id;
      return;
    }
    History.recordCreate(pending.label, point);
  }

  // Every entry acts on the map it was made on, so moving to another starts over
  static clear() {
    History.#undos = [];
    History.#redos = [];
    History.#pending = null;
    History.#notify();
  }

  static undo() {
    const entry = History.#undos.pop();
    if (!entry) {
      return null;
    }
    entry.undo();
    History.#redos.push(entry);
    History.#notify();
    return entry;
  }

  static redo() {
    const entry = History.#redos.pop();
    if (!entry) {
      return null;
    }
    entry.redo();
    History.#undos.push(entry);
    History.#notify();
    return entry;
  }

  static get nextUndo() {
    return History.#undos[History.#undos.length - 1] || null;
  }

  static get nextRedo() {
    return History.#redos[History.#redos.length - 1] || null;
  }

  static get size() {
    return History.#undos.length;
  }

  static onChange(callback) {
    History.#callbacks.push(callback);
    return callback;
  }

  static #notify() {
    History.#callbacks.forEach((callback) => callback(History));
  }
}
