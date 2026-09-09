import Point from "pages/coord_maps/point";
import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";
import Filter from "pages/coord_maps/filter";
import History from "pages/coord_maps/history";
import Shape from "pages/coord_maps/shape";
import Overlay from "pages/coord_maps/overlay";
import Here from "pages/coord_maps/here";
import Hidden from "pages/coord_maps/hidden";
import Toast from "components/toast";
import fetchJson from "components/fetchJson";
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
  Hidden.onChange(() => {
    renderHiddenCount();
    renderPoints();
    renderShapes();
  });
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
  renderHiddenCount();
  renderHistory();
  renderShapes();
  bindOverlay();
  bindHere();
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

function bindToolbar(map) {
  document.querySelectorAll(".map-tool[data-panel]").forEach((button) => {
    button.addEventListener("click", () => togglePanel(button.dataset.panel));
  });

  document.querySelectorAll("[data-close-panel]").forEach((button) => {
    button.addEventListener("click", () =>
      button.closest(".map-panel").classList.remove("open"),
    );
  });

  document.querySelector("#show-hidden").addEventListener("click", () => Hidden.showAll());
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

// Setting it by hand, for when nothing is posting it for you
function bindHere() {
  const on = (selector, event, handler) =>
    document.querySelector(selector).addEventListener(event, handler);

  on("#set-here", "click", () => {
    const coords = document.querySelector("#here-coords").value.trim();
    const yaw = document.querySelector("#here-yaw").value.trim();

    if (!coords) {
      return Toast.error("Give a position, like 410 74 -2558");
    }

    // Says which map, so it lands here rather than wherever the world had you
    fetchJson(map.hereUrl, {
      method: "PUT",
      body: { coords, yaw: yaw || null, map: map.name, at: Date.now() },
    }).catch(
      (error) => Toast.error(`Could not set here. ${error.message}`),
    );
  });

  on("#clear-here", "click", () =>
    fetchJson(map.hereUrl, { method: "DELETE" }).catch((error) =>
      Toast.error(`Could not clear here. ${error.message}`),
    ),
  );

  on("#setting-follow-here-pan", "change", (evt) => {
    Settings.set("followHerePan", evt.target.checked);

    if (evt.target.checked && !Here.centre(false)) {
      Toast.info("Nothing to follow yet - set a position first");
    }
  });

  on("#setting-follow-here", "change", (evt) => {
    Settings.set("followHere", evt.target.checked);

    if (evt.target.checked && !Here.follow()) {
      Toast.info("Nothing to follow yet - set a position with a facing first");
    }
  });

  // Laying a map over this one can bring a position into view, or take it away
  Overlay.onChange(() => {
    renderHereNote();
    renderHereRow();
  });

  Here.onChange(() => {
    renderHereNote();
    renderHereRow();
    if (Settings.get("pointOrder") === "here") {
      renderPoints();
    }
  });

  // The note carries how long ago it was set, which goes stale on its own
  setInterval(renderHereNote, 5000);
  renderHereNote();
  renderHereRow();
}

// Kept above the list and out of it, so moving does not redraw every point and
// redrawing the points does not disturb this
function renderHereRow() {
  const host = document.querySelector("#here-row");
  if (!host) {
    return;
  }
  host.innerHTML = "";
  if (!Here.active) {
    return;
  }

  const row = document.createElement("div");
  row.className = "point-row";
  row.appendChild(hereIcon());

  const label = document.createElement("button");
  label.type = "button";
  label.className = "point-label";
  label.title = "Centre on where you are";
  label.addEventListener("click", () => Here.jump());

  const name = document.createElement("span");
  name.className = "point-name";
  name.textContent = "Here";
  label.appendChild(name);

  const coords = document.createElement("span");
  coords.className = "point-coords";
  const yaw = Here.state.yaw;
  const facing = yaw === null || yaw === undefined ? "" : ` · facing ${Math.round(yaw)}°`;
  coords.textContent = `${Here.coordsText()}${facing}`;
  label.appendChild(coords);

  if (!Here.onThisMap) {
    const source = document.createElement("span");
    source.className = "point-notes";
    source.textContent = `on ${Here.state.map}`;
    label.appendChild(source);
  }

  row.appendChild(label);
  host.appendChild(row);
}

// The same ring and arrow the canvas draws, pointing the same way
function hereIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", 16);
  svg.setAttribute("height", 16);
  svg.classList.add("shape-icon");

  const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  ring.setAttribute("cx", 8);
  ring.setAttribute("cy", 8);
  ring.setAttribute("r", 5);
  ring.setAttribute("fill", "none");
  ring.setAttribute("stroke", "currentColor");
  ring.setAttribute("stroke-width", 1.5);
  svg.appendChild(ring);

  const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  dot.setAttribute("cx", 8);
  dot.setAttribute("cy", 8);
  dot.setAttribute("r", 2);
  dot.setAttribute("fill", "currentColor");
  svg.appendChild(dot);

  return svg;
}

function renderHereNote() {
  const note = document.querySelector("#here-note");
  if (!note) {
    return;
  }
  if (!Here.known) {
    note.textContent = "Nothing has said where you are yet.";
    return;
  }

  const yaw = Here.state.yaw;
  const facing = yaw === null || yaw === undefined ? "no facing" : `facing ${Math.round(yaw)}°`;
  const where = Here.onThisMap
    ? ""
    : ` on ${Here.state.map}${Here.active ? ", shown here scaled" : " — lay that map over this one to see it"}`;

  note.textContent = `${Here.coordsText()}, ${facing}${where}, ${describeAge(Here.age)}.`;
}

function describeAge(seconds) {
  if (seconds === null) {
    return "set at some point";
  }
  if (seconds < 10) {
    return "just now";
  }
  if (seconds < 90) {
    return `${Math.round(seconds)}s ago`;
  }
  if (seconds < 5400) {
    return `${Math.round(seconds / 60)}m ago`;
  }

  return `${Math.round(seconds / 3600)}h ago`;
}

// Only this world's other maps, each with its own live subscription
function bindOverlay() {
  Overlay.onChange(renderOverlays);
  Point.onChange(renderOverlays);
  renderOverlays();
}

function renderOverlays() {
  const host = document.querySelector("#overlay-list");
  const note = document.querySelector("#overlay-note");
  if (!host) {
    return;
  }

  const others = map.otherMaps;
  document.querySelector("#overlay-field").classList.toggle("hidden", others.length === 0);
  host.innerHTML = "";

  others.forEach((other) => {
    const label = document.createElement("label");
    label.className = "check";

    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = Overlay.showing(other.friendly_url);
    box.addEventListener("change", () => Overlay.toggle(other.friendly_url));
    label.appendChild(box);

    const scale = other.scale === map.scale ? "" : ` — ×${describeFactor(other.scale / map.scale)}`;
    label.append(`${other.name}${scale}`);
    host.appendChild(label);
  });

  const shown = Overlay.entries.length;
  note.textContent = shown === 0
    ? ""
    : `${shown} map${shown === 1 ? "" : "s"} laid over this one, following along as ${shown === 1 ? "it changes" : "they change"}.`;
}

function describeFactor(factor) {
  if (factor === 1) {
    return "1";
  }
  return factor > 1 ? String(factor) : `1/${Math.round(1 / factor)}`;
}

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
  set("#setting-follow-here", "checked", values.followHere);
  set("#setting-follow-here-pan", "checked", values.followHerePan);
  set("#setting-grid-labels", "checked", values.gridLabels);
  set("#setting-remember-view", "checked", values.rememberView);
}

// In the panel's own header, where it holds its place whether or not anything
// is hidden - appearing above the list would shove the row you just clicked
// out from under the cursor.
function renderHiddenCount() {
  const button = document.querySelector("#show-hidden");
  if (!button) {
    return;
  }

  button.textContent = `show ${Hidden.count} hidden`;
  button.style.visibility = Hidden.count > 0 ? "visible" : "hidden";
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
  const hidden = Hidden.shape(shape.id);
  const row = document.createElement("div");
  row.className = `point-row${hidden ? " off" : ""}`;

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
      [eyeIcon(hidden), hidden ? "Show on the map" : "Hide from the map", () => Hidden.toggleShape(shape.id)],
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
  const order = Settings.get("pointOrder");

  if (order === "here" && Here.active) {
    return [...Point.points].sort(
      (a, b) => Here.groundDistanceTo(a) - Here.groundDistanceTo(b) || a.id - b.id,
    );
  }
  if (order === "nearest") {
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
  const order = Settings.get("pointOrder");
  document.querySelector("#point-order").value = order;

  if (Point.points.length === 0) {
    note.textContent = "";
    return;
  }

  if (order === "here") {
    note.textContent = Here.active
      ? `Measured from where you are, ${Here.coordsText()}.`
      : "Nowhere to measure from, so this is by name for now.";
    return;
  }

  if (order !== "nearest") {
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
  const hidden = Hidden.point(point.id);
  const row = document.createElement("div");
  row.className = `point-row${Filter.faded(point) ? " dimmed" : ""}${hidden ? " off" : ""}`;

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
      [eyeIcon(hidden), hidden ? "Show on the map" : "Hide from the map", () => Hidden.togglePoint(point.id)],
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
    if (glyph instanceof Node) {
      button.appendChild(glyph);
    } else {
      button.textContent = glyph;
    }
    button.addEventListener("click", handler);
    host.appendChild(button);
  });

  return host;
}

// An eye, struck through when the thing is off the map
function eyeIcon(hidden) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", 14);
  svg.setAttribute("height", 14);
  svg.classList.add("eye-icon");

  const draw = (name, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    node.setAttribute("fill", "none");
    node.setAttribute("stroke", "currentColor");
    node.setAttribute("stroke-width", 1.4);
    svg.appendChild(node);
  };

  draw("path", { d: "M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8Z" });
  draw("circle", { cx: 8, cy: 8, r: 2.1 });
  if (hidden) {
    draw("path", { d: "M2.5 13.5 13.5 2.5" });
  }

  return svg;
}
