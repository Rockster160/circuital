export default class Mouse {
  constructor(evt, map) {
    const { sx, sy } = map.pointer(evt);
    this.clientX = sx;
    this.clientY = sy;

    const { h, v } = map.worldAt(evt);
    this.h = h;
    this.v = v;

    this.button = evt.button;
    this.alt = evt.altKey;
    this.point = null;

    this.dragging = false;
  }

  get btn() {
    if (this.button === 0) {
      return "left";
    }
    if (this.button === 1) {
      return "middle";
    }
    if (this.button === 2) {
      return "right";
    }
  }
  get left() {
    return this.btn == "left";
  }
  get middle() {
    return this.btn == "middle";
  }
  get right() {
    return this.btn == "right";
  }
}
