// One place where every label on the map is put down.
//
// Labels used to be drawn as each thing was drawn, which meant a crowded
// corner of the map turned into a pile of text nobody could read. Everything
// queues here instead, and whatever would land on top of a label already
// written is left off. The thing itself is still drawn, so a dropped label is
// a point you can click rather than a point you cannot see - and zooming in
// spreads them out until they all fit.
export default class Labels {
  static #queued = [];
  static #placed = [];

  static begin() {
    Labels.#queued = [];
    Labels.#placed = [];
  }

  static add(entry) {
    Labels.#queued.push(entry);
    return entry;
  }

  static flush() {
    // At the same importance, the nearer to you goes first, then the higher
    // up. A stable sort, so anything still tied keeps the order it was queued.
    [...Labels.#queued]
      .sort((a, b) =>
        a.priority - b.priority ||
        (a.away ?? Infinity) - (b.away ?? Infinity) ||
        (b.height ?? -Infinity) - (a.height ?? -Infinity))
      .forEach(({ box, draw, offsets }) => {
        if (!box) {
          return draw([0, 0]);
        }

        // Something anchored to one exact spot - a point's own name - has only
        // the one place it can go. A name floating in the middle of an area
        // can shuffle a little to find a gap.
        const spot = (offsets || [[0, 0]]).find(
          ([dx, dy]) => !Labels.collides(shift(box, dx, dy)),
        );
        if (!spot) {
          return;
        }

        Labels.#placed.push(shift(box, spot[0], spot[1]));
        draw(spot);
      });

    Labels.#queued = [];
  }

  static collides(box) {
    return Labels.#placed.some(
      (other) =>
        box.x < other.x + other.width &&
        box.x + box.width > other.x &&
        box.y < other.y + other.height &&
        box.y + box.height > other.y,
    );
  }

  static get placed() {
    return Labels.#placed.length;
  }
}

function shift(box, dx, dy) {
  return { x: box.x + dx, y: box.y + dy, width: box.width, height: box.height };
}
