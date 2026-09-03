import fullCanvasTick from "components/fullCanvasTick";
import Modal from "components/modal";
import Keyboard from "components/keyboard";
import Toast from "components/toast";
import Point from "pages/coord_maps/point";
import Shape from "pages/coord_maps/shape";
import Overlay from "pages/coord_maps/overlay";
import Map from "pages/coord_maps/map";
import History from "pages/coord_maps/history";
import Settings from "pages/coord_maps/settings";
import Filter from "pages/coord_maps/filter";
import { initPanels, togglePanel, toggleMeasure, updateScale } from "pages/coord_maps/panels";
import { initPointForm } from "pages/coord_maps/point_form";
import { initShapeForm } from "pages/coord_maps/shape_form";
import drawCompass from "pages/coord_maps/compass";
import { destroyPoint, copyPoint } from "pages/coord_maps/actions";
import fetchJson from "components/fetchJson";

let map = null;

fullCanvasTick("coord-map", {
  hidpi: true,
  setup: (canvas, ctx) => {
    map = new Map(canvas, ctx);

    // Handles for the console - the canvas has no DOM to poke at otherwise
    window.map = map;
    window.Point = Point;
    window.Shape = Shape;
    window.Overlay = Overlay;
    window.History = History;

    initPanels(map);
    initPointForm();
    initShapeForm();
    Filter.restore();

    Point.onChange((points, added) => History.noteCreated(added));
    Point.onState((data) => Shape.setShapes(data.shapes));
  },
  tick: (canvas, ctx, time) => {
    map.drawGrid();
    // Shapes are the ground everything else is drawn on, then another map if
    // one is laid underneath, then this map's own points
    Shape.draw();
    Overlay.draw();
    Point.draw();
    Point.drawEdgeMarkers();
    map.drawOverlays();

    drawOrigin();
    drawMeasure();
    drawCompass();
    drawHover();

    updateScale(map);
  },
});

function drawOrigin() {
  map.ctx.fillStyle = Settings.colors.label;
  map.ctx.globalAlpha = 0.6;
  map.ctx.font = "10px Arial";
  map.ctx.textAlign = "left";
  map.ctx.fillText("(0,0)", 5 + map.fx(0), 12 + map.fv(0));
  map.ctx.globalAlpha = 1;
}

// Coordinates under the cursor, with the paired dimension worked out for you
function drawHover() {
  if (map.hoverX === null || map.hoverY === null) {
    return;
  }
  const x = Math.round(map.absX(map.hoverX));
  const v = Math.round(map.absV(map.hoverY));

  map.ctx.fillStyle = Settings.colors.label;
  map.ctx.font = "11px Arial";
  map.ctx.textAlign = "left";
  map.ctx.fillText(`(${x}, ${v})`, 12 + map.hoverX, 6 + map.hoverY);

  if (map.pairedDimension) {
    map.ctx.globalAlpha = 0.6;
    map.ctx.fillText(
      `${map.pairedDimension} ${map.convert(x)}, ${map.convert(v)}`,
      12 + map.hoverX,
      19 + map.hoverY,
    );
    map.ctx.globalAlpha = 1;
  }
}

function drawMeasure() {
  const measure = map.measure;
  if (!measure) {
    return;
  }
  const ctx = map.ctx;
  const [x1, v1, x2, v2] = [
    map.fx(measure.from.h),
    map.fv(measure.from.v),
    map.fx(measure.to.h),
    map.fv(measure.to.v),
  ];

  ctx.save();
  ctx.strokeStyle = Settings.colors.label;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  map.drawLine(x1, v1, x2, v2);
  ctx.setLineDash([]);

  [[x1, v1], [x2, v2]].forEach(([cx, cy]) => ctx.stroke(map.dotPath(cx, cy, 8)));

  const dh = Math.round(measure.to.h - measure.from.h);
  const dv = Math.round(measure.to.v - measure.from.v);
  const distance = Math.round(Math.hypot(dh, dv));

  ctx.fillStyle = Settings.colors.label;
  ctx.font = "12px Arial";
  ctx.textAlign = "center";
  ctx.fillText(
    `${distance.toLocaleString()} blocks  (Δ${map.horizontalAxis} ${dh.toLocaleString()}, Δ${map.verticalAxis} ${dv.toLocaleString()})`,
    (x1 + x2) / 2,
    (v1 + v2) / 2 - 8,
  );
  ctx.restore();
}

const typing = () =>
  ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);

// Several modals share the page now, so a shortcut has to know which one it is
// looking at rather than just that something is open
const modalOpen = (id) => !!document.querySelector(`${id}.show`);

Keyboard.on(["Control+z", "Meta+z"], (evt) => {
  // Leave the browser's own undo alone while typing into the point form
  if (typing()) {
    return;
  }
  evt.preventDefault();

  const entry = History.undo();
  entry ? Toast.info(`Undid ${entry.label}`) : Toast.info("Nothing left to undo");
});

Keyboard.on(["Control+Shift+Z", "Meta+Shift+z"], (evt) => {
  if (typing()) {
    return;
  }
  evt.preventDefault();

  const entry = History.redo();
  entry ? Toast.info(`Redid ${entry.label}`) : Toast.info("Nothing left to redo");
});

Keyboard.on("Enter", () => {
  // Enter inside a field belongs to that field: the browser submits the point
  // form itself, and a shape definition wants the newline
  if (typing()) {
    return;
  }
  if (!Modal.shown()) {
    return Map.constrain();
  }
  if (modalOpen("#new_point")) {
    Point.submitForm();
  }
});

Keyboard.on("Backspace", () => {
  if (typing() || !modalOpen("#new_point")) {
    return;
  }
  const id = document.querySelector("input#id").value;
  Modal.hide();
  if (id) {
    destroyPoint(id);
  }
});

Keyboard.on("i", () => !typing() && !Modal.shown() && togglePanel("#map-index"));
Keyboard.on("s", () => !typing() && !Modal.shown() && togglePanel("#map-settings"));
Keyboard.on(["Shift+?", "h"], () => !typing() && !Modal.shown() && togglePanel("#map-legend"));
Keyboard.on("m", () => !typing() && !Modal.shown() && toggleMeasure(map));
Keyboard.on("c", () => {
  if (typing() || Modal.shown() || map.hoverX === null) {
    return;
  }
  copyPoint(Point.at(map.absX(map.hoverX), map.absV(map.hoverY)));
});
Keyboard.on("Escape", () => {
  if (map?.measuring) {
    toggleMeasure(map);
  }
});

Modal.onShow((modal) => (map.dragging = false));
Modal.onHide((modal) => (map.dragging = false));

const form = document.querySelector("#point-form");
let lastSubmit = { body: null, at: 0 };

form.addEventListener("submit", (evt) => {
  evt.preventDefault();

  Modal.hide();

  const formJson = Object.fromEntries(new FormData(form).entries());
  // An unchecked box sends nothing at all, which would look like "unchanged"
  formJson.pinned = document.querySelector("input#pinned").checked;

  // Two identical submits back to back are a double fire, not two points.
  // Dragging out a new point does submit twice in quick succession, but with
  // different coordinates each time, so it is not caught by this.
  const body = JSON.stringify(formJson);
  const at = performance.now();
  if (body === lastSubmit.body && at - lastSubmit.at < 500) {
    return;
  }
  lastSubmit = { body, at };

  // Snapshot before the save so undo has something to restore. A new point has
  // no id yet, so its undo is parked until the server broadcasts it back.
  const existing = formJson.id && Point.find(formJson.id);
  if (existing) {
    const prior = existing.attrs();
    History.record({
      label: `edit ${existing.name || "point"}`,
      undo: () => Point.patch(existing.id, prior),
      redo: () => Point.patch(existing.id, { ...formJson, id: undefined }),
    });
  } else {
    History.expectCreate("create point");
  }

  fetchJson(Point.endpoint(), { method: "POST", body: formJson })
    .catch((error) => {
      History.forgetCreate();
      console.error("[ERROR] Failed to save:", error);
      Toast.error("Could not save that point - the map has been reloaded.");
      Point.resync();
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
