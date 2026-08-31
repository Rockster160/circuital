import Modal from "components/modal";
import Map from "pages/coord_maps/map";
import History from "pages/coord_maps/history";
import fetchJson from "components/fetchJson";

export default class Point {
  static points = [];
  constructor({ id, x, z, color, name, width, shape, line_to_ids }) {
    this.id = id;
    this.x = x;
    this.z = z;
    this.color = color || "#0160FF";
    this.name = name || "";
    this.map = Map.instance;
    this.width = width || 12;
    this.shape = shape || "circle";
    this.line_to_ids = line_to_ids || [];
  }

  static add(point_data) {
    const point = new Point(point_data);
    Point.points = Point.points.filter((other) => other.id !== point.id);

    Point.points.push(point);
    return point;
  }

  static find(id) {
    return this.points.find((point) => point.id === Number(id));
  }

  static at(x, z) {
    return this.points.find((point) => {
      const { x1, x2, z1, z2 } = point.outerBounds();
      if (x >= x1 && x <= x2 && z >= z1 && z <= z2) {
        // return point.isAt(x, y)
        // Map.instance.isPointInPath(point.path(), x, y)
        // Check for actual collision
        return true;
      } else {
        return false;
      }
    });
  }

  static new(args) {
    this.form(args);
  }

  static edit(point) {
    this.form(point);
  }

  static create(point_data) {
    const point = Point.add(point_data);
    this.form({ ...point_data, id: null, form: false });
    return point;
  }

  static form({ id, x, z, name, color, shape, connect_from_id, form = true }) {
    if (id) {
      document.querySelector("input#id").value = id;
      document.querySelector(".delete-coord").classList.remove("hidden");
    } else {
      document.querySelector("input#id").value = null;
      document.querySelector(".delete-coord").classList.add("hidden");
    }
    document.querySelector("input#x").value = Math.round(x);
    document.querySelector("input#z").value = Math.round(z);
    document.querySelector("input#color").value = color || "#0160FF";
    document.querySelector("input#name").value = name || "";
    document.querySelector("select#shape").value = shape || "circle";
    document.querySelector("input#connect_from_id").value =
      connect_from_id || null;

    if (form) {
      if (!Modal.shown()) {
        Modal.show("#new_point");
      }
    } else {
      document.querySelector(".modal form").dispatchEvent(new Event("submit"));
    }
  }

  static endpoint(id) {
    const action = document.querySelector(".modal form").action;
    return id ? `${action}/${id}` : action;
  }

  static patch(id, attrs) {
    return fetchJson(Point.endpoint(id), {
      method: "PATCH",
      body: attrs,
    }).catch((error) => console.error("[ERROR] Failed to update:", error));
  }

  static post(attrs) {
    return fetchJson(Point.endpoint(), { method: "POST", body: attrs }).catch(
      (error) => console.error("[ERROR] Failed to create:", error),
    );
  }

  static remove(id) {
    return fetchJson(Point.endpoint(id), { method: "DELETE" }).catch((error) =>
      console.error("[ERROR] Failed to destroy:", error),
    );
  }

  static setPoints(points) {
    const map = Map.instance;
    const restore_point = !!map?.mouse?.point;
    const restore_existing_id = restore_point && map.mouse.point.id;
    const old_ids = this.points.map((point) => point.id).filter(Boolean);

    Point.points = [];
    points.forEach((point_data) => Point.add(point_data));

    // A create only becomes undoable now, once the server has assigned an id
    const added = Point.points.find((point) => !old_ids.includes(point.id));
    History.resolveCreate(added, (point) => Point.remove(point.id));

    if (!restore_point) {
      return;
    }
    if (restore_existing_id) {
      map.mouse.point = Point.find(restore_existing_id);
    } else {
      map.mouse.point = added;
    }
  }

  static draw() {
    let map = Map.instance;
    // Draw lines first so they are underneath points
    this.points.forEach((point) => {
      point.line_to_ids.forEach((line_to_id) => {
        const otherPoint = Point.find(line_to_id);

        map.ctx.strokeStyle = point.color;
        map.ctx.lineWidth = 3;
        map.drawLine(
          map.fx(point.x),
          map.fz(point.z),
          map.fx(otherPoint.x),
          map.fz(otherPoint.z),
        );
      });
    });
    // Draw points
    this.points.forEach((point) => {
      const px = point.clientX();
      const py = point.clientY();
      point.draw();

      map.ctx.fillStyle = "grey";
      map.ctx.font = "10px Arial";
      map.ctx.textAlign = "left";
      map.ctx.fillText(`(${point.x},${point.z})`, 5 + px, 10 + py);
      map.ctx.fillText(point.name, 5 + px, 20 + py);
    });
  }

  toJson() {
    const skipAttrs = ["map", "line_to_ids"];
    let json = {};
    for (const key in this) {
      !skipAttrs.includes(key) && (json[key] = this[key]);
    }
    return json;
  }

  // The subset of a point the server persists - toJson also carries
  // client-only fields like width, which the controller would reject.
  attrs() {
    return {
      x: this.x,
      z: this.z,
      name: this.name,
      color: this.color,
      shape: this.shape,
    };
  }

  save(json) {
    return Point.patch(this.id, json || this.toJson());
  }

  destroy() {
    return Point.remove(this.id);
  }

  clientX() {
    return this.map.fx(this.x);
  }
  clientY() {
    return this.map.fz(this.z);
  }

  widthFx() {
    return this.width * this.map.invZoom;
  }
  heightFy() {
    return this.width * this.map.invZoom;
  }
  outerBounds() {
    const width = this.widthFx();
    const height = this.heightFy();
    return {
      x1: this.x - width,
      x2: this.x + width,
      z1: this.z - height,
      z2: this.z + height,
    };
  }

  isAt(x, y) {
    console.log(
      this.map.ctx.isPointInPath(this.path(), x, y),
      x,
      y,
      this.outerBounds(),
    );
    return this.map.ctx.isPointInPath(this.path(), x, y);
  }

  path() {
    const map = this.map;
    let w = this.width;

    if (this.shape === "circle") {
      w = w; // Circle is the basis of the width
      return map.dotPath(this.clientX(), this.clientY(), w);
    } else if (this.shape === "square") {
      w *= 0.8; // Slightly decrease the size of squares to match circles
      return map.squarePath(this.clientX(), this.clientY(), w, w);
    } else if (this.shape === "triangle") {
      w *= 1.1;
      return map.trianglePath(this.clientX(), this.clientY(), w);
    } else if (this.shape === "star") {
      w *= 1.4;
      return map.pointyPolyPath(this.clientX(), this.clientY(), w, w / 2, 5);
    } else {
      map.ctx.lineWidth = 2;
      map.ctx.strokeStyle = "red";
      map.ctx.stroke(map.dotPath(this.clientX(), this.clientY(), w));
      return;
    }
  }

  draw() {
    const map = this.map;
    const ctx = map.ctx;
    ctx.fillStyle = this.color || "#00F";
    ctx.fill(this.path());
  }
}
