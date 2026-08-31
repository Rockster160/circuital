// Undo stack for map edits.
//
// Every entry knows how to reverse itself by issuing the opposite request. The
// server broadcasts the result back over the map channel, so the canvas redraws
// itself from the reversed state rather than us patching it locally.
export default class History {
  static #entries = [];
  static #pendingCreate = null;
  static limit = 50;

  static record(entry) {
    History.#entries.push(entry);
    if (History.#entries.length > History.limit) {
      History.#entries.shift();
    }
    return entry;
  }

  // A new point has no id until the server assigns one, so creates are parked
  // here and recorded once the point comes back over the channel.
  static expectCreate(label) {
    History.#pendingCreate = { label };
  }

  static forgetCreate() {
    History.#pendingCreate = null;
  }

  static resolveCreate(point, undo) {
    if (!History.#pendingCreate || !point) {
      return;
    }
    const { label } = History.#pendingCreate;
    History.#pendingCreate = null;
    History.record({ label, undo: () => undo(point) });
  }

  static undo() {
    const entry = History.#entries.pop();
    if (!entry) {
      return null;
    }
    entry.undo();
    return entry;
  }

  static get size() {
    return History.#entries.length;
  }
}
