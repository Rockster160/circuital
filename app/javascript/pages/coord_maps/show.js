import fullCanvasTick from "components/fullCanvasTick";
import Modal from "components/modal";
import Point from "pages/coord_maps/point";
import Map from "pages/coord_maps/map";
import History from "pages/coord_maps/history";
import fetchJson from "components/fetchJson";
import Keyboard from "components/keyboard";

let map = null;

fullCanvasTick("coord-map", {
  setup: (canvas, ctx) => {
    map = new Map(canvas, ctx);
    window.map = map;
  },
  tick: (canvas, ctx, time) => {
    map.drawGrid();
    Point.draw(map);

    map.ctx.fillStyle = "grey";
    map.ctx.font = "10px Arial";
    map.ctx.fillText("(0,0)", 5 + map.fx(0), 10 + map.fz(0));

    const mx = Math.round(map.absX(map.hoverX));
    const mz = Math.round(map.absZ(map.hoverY));
    if (map.hoverX !== null || map.hoverY !== null) {
      map.ctx.fillText(`(${mx},${mz})`, 10 + map.hoverX, 5 + map.hoverY);
    }
  },
});

// Undoing a delete re-creates the point, so it comes back with a new id and
// without whatever lines it used to have.
const destroyPoint = (id) => {
  const point = Point.find(id);
  if (!point) {
    return;
  }
  const prior = point.attrs();
  History.record({
    label: `delete ${point.name || "point"}`,
    undo: () => Point.post(prior),
  });
  point.destroy();
};

Keyboard.on(["Control+z", "Meta+z"], (evt) => {
  // Leave the browser's own undo alone while typing into the point form
  if (document.activeElement?.tagName === "INPUT") {
    return;
  }
  evt.preventDefault();

  const entry = History.undo();
  console.log(entry ? `Undid: ${entry.label}` : "Nothing left to undo");
});

Keyboard.on("Enter", () => {
  if (Modal.shown()) {
    document.querySelector(".modal form").dispatchEvent(new Event("submit"));
  } else {
    Map.constrain();
  }
});
Keyboard.on("Backspace", () => {
  if (Modal.shown()) {
    if (document.activeElement.tagName !== "INPUT") {
      const id = document.querySelector("input#id").value;
      Modal.hide();
      if (id) {
        destroyPoint(id);
      }
    }
  }
});

Modal.onShow((modal) => (map.dragging = false));
Modal.onHide((modal) => (map.dragging = false));

const form = document.querySelector(".modal form");
form.addEventListener("submit", (evt) => {
  evt.preventDefault();

  Modal.hide();

  const formData = new FormData(form);
  const formJson = Object.fromEntries(formData.entries());

  // Snapshot before the save so undo has something to restore. A new point has
  // no id yet, so its undo is parked until the server broadcasts it back.
  const existing = formJson.id && Point.find(formJson.id);
  if (existing) {
    const prior = existing.attrs();
    History.record({
      label: `edit ${existing.name || "point"}`,
      undo: () => Point.patch(existing.id, prior),
    });
  } else {
    History.expectCreate("create point");
  }

  fetchJson(form.action, { method: "POST", body: formJson })
    .then((data) => {
      // console.log("Created:", data);
    })
    .catch((error) => {
      History.forgetCreate();
      console.error("[ERROR] Failed to create:", error);
    });
});

document.querySelector(".delete-coord").addEventListener("click", (evt) => {
  const id = document.querySelector("input#id").value;
  if (!id) {
    return;
  }

  evt.preventDefault();

  Modal.hide();
  destroyPoint(id);
});
