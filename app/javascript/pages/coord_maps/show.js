import fullCanvasTick from "components/fullCanvasTick";
import Modal from "components/modal";
import Keyboard from "components/keyboard";
import Toast from "components/toast";
import Point from "pages/coord_maps/point";
import Shape from "pages/coord_maps/shape";
import Overlay from "pages/coord_maps/overlay";
import Labels from "pages/coord_maps/labels";
import Here from "pages/coord_maps/here";
import Entities from "pages/coord_maps/entities";
import Hidden from "pages/coord_maps/hidden";
import Tracked from "pages/coord_maps/tracked";
import Map from "pages/coord_maps/map";
import History from "pages/coord_maps/history";
import Settings from "pages/coord_maps/settings";
import Filter from "pages/coord_maps/filter";
import { initPanels, togglePanel, toggleMeasure, updateScale } from "pages/coord_maps/panels";
import { initPointForm } from "pages/coord_maps/point_form";
import { initShapeForm } from "pages/coord_maps/shape_form";
import { initColorClipboard } from "pages/coord_maps/color_clipboard";
import drawCompass, { compassCentre, compassContains } from "pages/coord_maps/compass";
import { destroyPoint, copyPoint } from "pages/coord_maps/actions";
import fetchJson from "components/fetchJson";
import { followDimension } from "pages/coord_maps/world_maps";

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
    window.Here = Here;
    window.Entities = Entities;
    window.compass = { centre: compassCentre, contains: compassContains };
    window.History = History;

    initPanels(map);
    Overlay.restore();
    initPointForm();
    initShapeForm();
    initColorClipboard();
    Filter.restore();
    Hidden.restore();
    Tracked.restore();
    Entities.watch();
    followDimension();

    Point.onChange((points, added) => History.noteCreated(added));
    Point.onState((data) => {
      map.adopt(data.map);
      Here.adopt(data.map?.here);
      Shape.setShapes(data.shapes);
    });
  },
  tick: (canvas, ctx, time) => {
    // The grid draws itself onto the canvas already turned, so that it can be
    // clipped and labelled where the lines actually meet the edge
    map.drawGrid();

    ctx.save();
    map.applyRotation(ctx);

    // Everything queues its labels rather than drawing them, so that they can
    // be laid out together once the map underneath is finished
    Labels.begin();

    // Shapes are the ground everything else is drawn on, then another map if
    // one is laid underneath, then this map's own points
    Shape.draw();
    Overlay.draw();
    Point.draw();
    Entities.draw();
    Here.draw();
    map.drawOverlays();

    drawOrigin();
    drawMeasure();
    Labels.flush();

    // Always on top: it follows the cursor, so it has to be readable
    drawHover();

    ctx.restore();

    // Fixed to the canvas rather than to the map
    Point.drawEdgeMarkers();
    drawCompass();

    updateScale(map);
  },
});

function drawOrigin() {
  const ctx = map.ctx;

  ctx.fillStyle = Settings.colors.label;
  ctx.globalAlpha = 0.6;
  ctx.font = "10px Arial";
  ctx.textAlign = "left";
  map.upright(ctx, map.fx(0), map.fv(0), (x, y) => ctx.fillText("(0,0)", x + 5, y + 12));
  ctx.globalAlpha = 1;
}

// Coordinates under the cursor, and where they fall on any map laid over this one
function drawHover() {
  if (map.hoverX === null || map.hoverY === null) {
    return;
  }
  const ctx = map.ctx;
  const x = Math.round(map.absX(map.hoverX));
  const v = Math.round(map.absV(map.hoverY));

  ctx.fillStyle = Settings.colors.label;
  ctx.font = "11px Arial";
  ctx.textAlign = "left";

  map.upright(ctx, map.hoverX, map.hoverY, (lx, ly) => {
    ctx.fillText(`(${x}, ${v})`, lx + 12, ly + 6);

    // Where the cursor falls on each map laid over this one
    ctx.globalAlpha = 0.6;
    Overlay.conversions().forEach((entry, index) => {
      ctx.fillText(
        `${entry.name} ${Overlay.toSource(entry, x)}, ${Overlay.toSource(entry, v)}`,
        lx + 12,
        ly + 19 + index * 12,
      );
    });
    ctx.globalAlpha = 1;
  });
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
  map.upright(ctx, (x1 + x2) / 2, (v1 + v2) / 2, (lx, ly) =>
    ctx.fillText(
      `${distance.toLocaleString()} blocks  (Δ${map.horizontalAxis} ${dh.toLocaleString()}, Δ${map.verticalAxis} ${dv.toLocaleString()})`,
      lx,
      ly - 8,
    ),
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

Keyboard.on("Space", (evt) => {
  if (typing() || Modal.shown()) {
    return;
  }
  evt.preventDefault();

  if (!Here.centre()) {
    Toast.info("Nothing has said where you are yet");
  }
});

Keyboard.on("i", () => !typing() && !Modal.shown() && togglePanel("#map-index"));
Keyboard.on(
  "e",
  () => !typing() && !Modal.shown() && togglePanel("#map-entities"),
);
Keyboard.on("r", () => !typing() && !Modal.shown() && togglePanel("#map-reminders"));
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
  // Which map the point is on - one laid over this one, or this map itself
  const owner = form.dataset.owner || null;
  // An unchecked box sends nothing at all, which would look like "unchanged"
  formJson.pinned = document.querySelector("input#pinned").checked;
  formJson.home = document.querySelector("input#home").checked;
  const track = document.querySelector("input#track_point").checked;
  if (formJson.id) {
    Tracked.setPoint(formJson.id, track);
  }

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
  } else if (!owner) {
    History.expectCreate("create point");
  }

  // Undo deletes the id this answers with, so it must never be an older point merged into
  fetchJson(Point.endpoint(), {
    method: "POST",
    body: { ...formJson, map: owner || map.key, merge: false },
  })
    .then((data) => {
      // A new point can only be tracked once it has an id to be tracked by
      if (track && data?.id) {
        Tracked.setPoint(data.id, true);
      }

      // Undo for a new point waits to hear it broadcast on this map's channel,
      // which one on an overlaid map never is - the response has its id instead
      if (owner && !existing && data?.id) {
        History.recordCreate("create point", {
          id: data.id,
          attrs: () => ({ ...formJson, id: undefined, connect_from_id: undefined, map: owner }),
        });
      }
    })
    .catch((error) => {
      History.forgetCreate();
      console.error("[ERROR] Failed to save:", error);
      Toast.error(`Could not save that point. ${error.message}`);

      // Put the form back with what was typed, rather than losing it. Those
      // numbers are in an overlaid map's own units, which the form would scale
      // again, so one of those is left to the resync.
      if (owner) {
        return Point.resync();
      }
      Point.form({
        ...formJson,
        tags: String(formJson.tags || "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      });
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
