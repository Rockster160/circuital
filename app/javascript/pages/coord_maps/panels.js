import Point from "pages/coord_maps/point";
import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";
import Filter from "pages/coord_maps/filter";
import History from "pages/coord_maps/history";
import Shape from "pages/coord_maps/shape";
import Overlay from "pages/coord_maps/overlay";
import shapeIcon from "pages/coord_maps/shape_icon";
import { openShape } from "pages/coord_maps/shape_form";
import { destroyPoint, destroyShape, copyPoint, jumpToPoint } from "pages/coord_maps/actions";

let query = "";
let lastScale = "";
let map = null;

export function initPanels(instance) {
  map = instance;

  bindToolbar(map);
  renderPlanes();
  bindSettings();
  bindSearch();

  Point.onChange(() => {
    renderTags();
    renderPoints();
  });
  Shape.onChange(renderShapes);
  Overlay.onChange(renderOverlayNote);
  Filter.onChange(() => {
    renderTags();
    renderPoints();
  });
  Settings.onChange(() => {
    syncSettingsInputs();
    applyChrome();
    renderPoints();
  });
  History.onChange(renderHistory);

  syncSettingsInputs();
  applyChrome();
  renderHistory();
  renderShapes();
  bindOverlay();
}

// One map laid over another only makes sense between dimensions, so the note
// spells out what the coordinates are being multiplied by.
function bindOverlay() {
  const select = document.querySelector("#setting-overlay");
  if (!select) {
    return;
  }

  select.addEventListener("change", () => {
    const option = select.selectedOptions[0];
    Overlay.load(select.value, option && option.dataset.stateUrl);
  });

  document
    .querySelector("#setting-overlay-scale")
    .addEventListener("change", (evt) => Overlay.setScale(evt.target.value));

  Overlay.restore(select);
  renderOverlayNote();
}

function renderOverlayNote() {
  const field = document.querySelector("#overlay-scale-field");
  const note = document.querySelector("#overlay-note");
  if (!field) {
    return;
  }

  field.classList.toggle("hidden", !Overlay.source);
  document.querySelector("#setting-overlay-scale").value = Settings.get("overlayScale") || "";

  if (!Overlay.source) {
    note.textContent = "";
    return;
  }

  const count = Overlay.points.length;
  const reason = Overlay.suggestion.reason;
  const chosen =
    Overlay.override === null
      ? `worked out from the dimensions${reason ? ` — ${reason}` : ""}`
      : "chosen by hand";

  note.textContent =
    `${count} point${count === 1 ? "" : "s"} from ${Overlay.source.name}, ` +
    `at ${describeFactor(Overlay.factor)}, ${chosen}.`;
}

function describeFactor(factor) {
  if (factor === 1) {
    return "the same coordinates";
  }
  return factor > 1 ? `×${factor}` : `÷${Math.round(1 / factor)}`;
}

// The panels borrow the map's own colours so a light map does not sit behind
// dark chrome, and the other way around.
function applyChrome() {
  const colors = Settings.colors;
  const root = document.documentElement;

  root.style.setProperty("--map-bg", colors.background);
  root.style.setProperty("--map-grid", colors.grid);
  root.style.setProperty("--map-label", colors.label);
  document.body.dataset.mapContrast = isLight(colors.background) ? "light" : "dark";
}

function isLight(hex) {
  const value = String(hex || "").replace("#", "");
  if (value.length !== 6) {
    return false;
  }
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(value.substr(offset, 2), 16) / 255);

  return 0.299 * r + 0.587 * g + 0.114 * b > 0.55;
}

export function togglePanel(selector) {
  const panel = document.querySelector(selector);
  if (!panel) {
    return;
  }
  const showing = !panel.classList.contains("open");

  document.querySelectorAll(".map-panel").forEach((other) => other.classList.remove("open"));
  panel.classList.toggle("open", showing);

  document.querySelectorAll(".map-tool[data-panel]").forEach((button) => {
    button.classList.toggle("active", showing && button.dataset.panel === selector);
  });

  if (showing && selector === "#map-index") {
    document.querySelector("#point-search").focus();
  }
}

export function toggleMeasure(map) {
  map.measuring = !map.measuring;
  if (!map.measuring) {
    map.measure = null;
  }
  document.querySelector("#measure-tool").classList.toggle("active", map.measuring);
  document.querySelector("canvas#coord-map").classList.toggle("measuring", map.measuring);
}

// Scale readout: how far across the window reaches, and how wide one grid cell
// is, so a gap on the grid can be read as a number of blocks.
export function updateScale(map) {
  const span = map.viewSpan();
  const summary = `${map.gridSpacing}|${Math.round(span.width)}|${Math.round(span.height)}`;
  if (summary === lastScale) {
    return;
  }
  lastScale = summary;

  document.querySelector("#scale-step").textContent =
    `${map.gridSpacing.toLocaleString()} blocks per square`;
  document.querySelector("#scale-view").textContent =
    `View covers ${Math.round(span.width).toLocaleString()} × ${Math.round(
      span.height,
    ).toLocaleString()} blocks`;
  document.querySelector(".scale-bar").style.width =
    `${Math.min(160, Math.max(24, Math.round(map.gridSpacing * map.zoom)))}px`;
}

function bindToolbar(map) {
  document.querySelectorAll(".map-tool[data-panel]").forEach((button) => {
    button.addEventListener("click", () => togglePanel(button.dataset.panel));
  });

  document.querySelectorAll("[data-close-panel]").forEach((button) => {
    button.addEventListener("click", () =>
      button.closest(".map-panel").classList.remove("open"),
    );
  });

  document.querySelector("#measure-tool").addEventListener("click", () => toggleMeasure(map));
  document.querySelector("#undo-btn").addEventListener("click", () => History.undo());
  document.querySelector("#redo-btn").addEventListener("click", () => History.redo());
}

function bindSearch() {
  const input = document.querySelector("#point-search");
  input.addEventListener("input", () => {
    query = input.value.trim().toLowerCase();
    renderPoints();
    renderShapes();
  });

  document.querySelector("#point-order").addEventListener("change", (evt) => {
    Settings.set("pointOrder", evt.target.value);
    renderPoints();
  });
}

function bindSettings() {
  const on = (selector, event, handler) =>
    document.querySelector(selector).addEventListener(event, handler);

  on("#setting-plane", "change", (evt) => {
    Settings.set("plane", evt.target.value);
    // The axes cover wildly different ranges - height is hundreds where x and z
    // are thousands - so the view is refitted rather than left off screen
    Map.constrain();
  });
  on("#setting-grid-step", "change", (evt) => Settings.set("gridStep", evt.target.value));
  on("#setting-theme", "change", (evt) => Settings.applyTheme(evt.target.value));
  on("#setting-background", "input", (evt) => Settings.setColor("background", evt.target.value));
  on("#setting-grid", "input", (evt) => Settings.setColor("grid", evt.target.value));
  on("#setting-label", "input", (evt) => Settings.setColor("label", evt.target.value));
  on("#setting-fade", "input", (evt) => Settings.set("fade", Number(evt.target.value)));
  on("#setting-coords", "change", (evt) => Settings.set("coords", evt.target.checked));
  on("#setting-edges", "change", (evt) => Settings.set("edgeMarkers", evt.target.checked));
  on("#setting-compass", "change", (evt) => Settings.set("compass", evt.target.checked));
  on("#setting-grid-labels", "change", (evt) => Settings.set("gridLabels", evt.target.checked));
  on("#setting-remember-view", "change", (evt) => Settings.set("rememberView", evt.target.checked));
  on("#reset-settings", "click", () => Settings.reset());
}

// A flat map only has the one plane, so there is nothing to choose
function renderPlanes() {
  const field = document.querySelector("#plane-field");
  const select = document.querySelector("#setting-plane");
  const planes = map.planes();

  field.classList.toggle("hidden", planes.length < 2);
  select.innerHTML = "";
  planes.forEach(([value, label]) => select.appendChild(new Option(label, value)));
  select.value = map.plane;
}

function syncSettingsInputs() {
  const values = Settings.all;
  const set = (selector, prop, value) => (document.querySelector(selector)[prop] = value);

  set("#setting-plane", "value", map.plane);
  set("#setting-grid-step", "value", values.gridStep);
  set("#setting-theme", "value", values.theme);
  set("#setting-background", "value", values.background);
  set("#setting-grid", "value", values.grid);
  set("#setting-label", "value", values.label);
  set("#setting-fade", "value", values.fade);
  set("#setting-fade-value", "textContent", values.fade === 0 ? "— hidden" : `— ${values.fade}%`);
  set("#setting-coords", "checked", values.coords);
  set("#setting-edges", "checked", values.edgeMarkers);
  set("#setting-compass", "checked", values.compass);
  set("#setting-grid-labels", "checked", values.gridLabels);
  set("#setting-remember-view", "checked", values.rememberView);
}

function renderHistory() {
  const undo = document.querySelector("#undo-btn");
  const redo = document.querySelector("#redo-btn");

  undo.disabled = !History.nextUndo;
  redo.disabled = !History.nextRedo;
  undo.title = History.nextUndo ? `Undo ${History.nextUndo.label} (ctrl+z)` : "Nothing to undo";
  redo.title = History.nextRedo ? `Redo ${History.nextRedo.label} (ctrl+shift+z)` : "Nothing to redo";
}

function renderTags() {
  const host = document.querySelector("#tag-filter");
  const tags = Point.allTags();
  host.innerHTML = "";

  if (tags.length === 0) {
    host.classList.add("hidden");
    return;
  }
  host.classList.remove("hidden");

  tags.forEach((tag) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `tag-chip${Filter.has(tag) ? " active" : ""}`;
    chip.textContent = tag;
    chip.addEventListener("click", () => Filter.toggle(tag));
    host.appendChild(chip);
  });

  if (Filter.any) {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "tag-chip clear";
    clear.textContent = "show all";
    clear.addEventListener("click", () => Filter.clear());
    host.appendChild(clear);
  }
}

function renderPoints() {
  const host = document.querySelector("#point-list");
  if (!host) {
    return;
  }
  host.innerHTML = "";

  const matches = orderedPoints().filter(matchesQuery);

  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "point-empty";
    empty.textContent = query ? "Nothing matches that." : "No points yet.";
    host.appendChild(empty);
    return;
  }

  matches.forEach((point) => host.appendChild(pointRow(point)));
}

function renderShapes() {
  const host = document.querySelector("#shape-list");
  host.innerHTML = "";

  const matches = Shape.shapes.filter(
    (shape) =>
      !query ||
      `${shape.name} ${shape.notes} ${shape.summary()}`.toLowerCase().includes(query),
  );

  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "point-empty";
    empty.textContent = query ? "No shapes match that." : "No shapes yet.";
    return host.appendChild(empty);
  }

  matches.forEach((shape) => host.appendChild(shapeRow(shape)));
}

function shapeRow(shape) {
  const row = document.createElement("div");
  row.className = "point-row";

  const swatch = document.createElement("span");
  swatch.className = "shape-swatch";
  swatch.style.backgroundColor = shape.color;
  swatch.style.opacity = Math.max(0.35, shape.opacity / 100);
  row.appendChild(swatch);

  const label = document.createElement("button");
  label.type = "button";
  label.className = "point-label";
  label.title = "Edit this shape";
  label.addEventListener("click", () => openShape(shape));

  const name = document.createElement("span");
  name.className = "point-name";
  name.textContent = shape.name || shape.kind;
  label.appendChild(name);

  const summary = document.createElement("span");
  summary.className = "point-coords";
  summary.textContent = shape.summary();
  label.appendChild(summary);

  appendNotes(label, shape.notes);

  row.appendChild(label);
  row.appendChild(
    rowActions([
      ["✎", "Edit", () => openShape(shape)],
      ["✕", "Delete", () => destroyShape(shape)],
    ]),
  );

  return row;
}

// By name to look something up, or walked outward from home to see what is
// near what
function orderedPoints() {
  renderOrderNote();

  if (Settings.get("pointOrder") === "nearest") {
    return Point.nearestFirst(map.homePointId);
  }

  return [...Point.points].sort(
    (a, b) =>
      Number(!a.name) - Number(!b.name) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
      a.id - b.id,
  );
}

function renderOrderNote() {
  const note = document.querySelector("#order-note");
  const nearest = Settings.get("pointOrder") === "nearest";
  document.querySelector("#point-order").value = Settings.get("pointOrder");

  if (!nearest || Point.points.length === 0) {
    note.textContent = "";
    return;
  }

  const home = Point.home;
  note.textContent = home
    ? `Counting outward from ${home.name || "the start point"}.`
    : "No start point set, so counting outward from whatever is nearest 0, 0.";
}

function matchesQuery(point) {
  if (!query) {
    return true;
  }
  return [point.name, point.tags.join(" "), point.notes, point.copyText()]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

function pointRow(point) {
  const row = document.createElement("div");
  row.className = `point-row${Filter.faded(point) ? " dimmed" : ""}`;

  row.appendChild(shapeIcon(point));

  const label = document.createElement("button");
  label.type = "button";
  label.className = "point-label";
  label.title = "Jump to this point";
  label.addEventListener("click", () => jumpToPoint(point));

  const name = document.createElement("span");
  name.className = "point-name";
  name.textContent = point.name || "Unnamed";
  if (point.id === map.homePointId) {
    const home = document.createElement("span");
    home.className = "home-marker";
    home.textContent = "⌂";
    home.title = "the list starts here";
    name.prepend(home);
  }
  label.appendChild(name);

  const coords = document.createElement("span");
  coords.className = "point-coords";
  coords.textContent = point.copyText();
  label.appendChild(coords);

  if (point.tags.length) {
    const tags = document.createElement("span");
    tags.className = "point-tags";
    tags.textContent = point.tags.join(" · ");
    label.appendChild(tags);
  }

  appendNotes(label, point.notes);

  row.appendChild(label);
  row.appendChild(
    rowActions([
      ["✎", "Edit", () => Point.edit(point)],
      ["⧉", "Copy coordinates", () => copyPoint(point)],
      ["✕", "Delete", () => destroyPoint(point.id)],
    ]),
  );

  return row;
}

// A first line of the notes, so the list is worth scanning. The whole thing is
// in the form, and the title holds it for a hover.
function appendNotes(label, notes) {
  if (!notes || !notes.trim()) {
    return;
  }
  const [first] = notes.trim().split("\n");
  const note = document.createElement("span");

  note.className = "point-notes";
  note.textContent = first.length > 60 ? `${first.slice(0, 60)}…` : first;
  note.title = notes;
  label.appendChild(note);
}

function rowActions(actions) {
  const host = document.createElement("span");
  host.className = "row-actions";

  actions.forEach(([glyph, title, handler]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.title = title;
    button.textContent = glyph;
    button.addEventListener("click", handler);
    host.appendChild(button);
  });

  return host;
}
