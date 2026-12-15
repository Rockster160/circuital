import Point from "pages/coord_maps/point";
import Map from "pages/coord_maps/map";
import Settings from "pages/coord_maps/settings";
import Filter from "pages/coord_maps/filter";
import History from "pages/coord_maps/history";
import Shape from "pages/coord_maps/shape";
import Overlay from "pages/coord_maps/overlay";
import Here from "pages/coord_maps/here";
import Entities from "pages/coord_maps/entities";
import Hidden from "pages/coord_maps/hidden";
import Tracked from "pages/coord_maps/tracked";
import Alerts from "pages/coord_maps/alerts";
import Reminders from "pages/coord_maps/reminders";
import Toast from "components/toast";
import fetchJson from "components/fetchJson";
import describeAge from "pages/coord_maps/age";
import shapeIcon from "pages/coord_maps/shape_icon";
import { openShape } from "pages/coord_maps/shape_form";
import { destroyPoint, destroyShape, copyPoint, jumpToPoint } from "pages/coord_maps/actions";
import { showMap, onShowMap } from "pages/coord_maps/world_maps";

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
  Tracked.onChange(renderPoints);
  Filter.onChange(() => {
    renderTags();
    renderPoints();
  });
  Settings.onChange(() => {
    syncSettingsInputs();
    applyChrome();
    renderPoints();
    renderEntities();
    renderWatches();
    showEntityPanel();
  });
  History.onChange(renderHistory);

  syncSettingsInputs();
  applyChrome();
  showEntityPanel();
  renderWatches();
  renderHiddenCount();
  renderHistory();
  renderShapes();
  bindOverlay();
  bindHere();
  bindEntities();
  bindReminders();
  bindZoomLevel();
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

  const search = {
    "#map-index":     "#point-search",
    "#map-entities":  "#entity-search",
    "#map-reminders": "#reminder-search",
  }[selector];
  if (showing && search) {
    document.querySelector(search).focus();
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
  const level = map.zoomLevel;
  const summary = [
    map.gridSpacing,
    level,
    Settings.get("gridStep"),
    Math.round(span.width),
    Math.round(span.height),
  ].join("|");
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

  const zoom = document.querySelector("#zoom-level");
  zoom.textContent = describeZoom(level);
  zoom.title = `${zoomMeaning(level)}${level === 1 ? "" : ". Click for 1×"}`;
}

// Counted in chunks: 1× is one line per chunk, 2× splits each one, ¼× draws
// every fourth
function describeZoom(level) {
  return level >= 1 ? `${level}×` : `1/${Math.round(1 / level)}×`;
}

// What the chunk grid shows at this level. On another grid the level still
// counts in chunks, so it says so rather than describing lines that are not there.
function zoomMeaning(level) {
  const chunks = Settings.get("gridStep") === "chunks";
  const grid = chunks ? "" : " on the chunk grid";
  if (level === 1) {
    return `Every chunk boundary, and nothing in between${grid}`;
  }
  if (level > 1) {
    return `Every chunk boundary, split every ${16 / level} blocks${grid}`;
  }
  const every = Math.round(1 / level);
  const skipped = every === 2 ? "the one between is" : `the ${every - 1} between are`;
  return chunks
    ? `Every ${ordinal(every)} chunk boundary; ${skipped} ticked along the lines`
    : `Every ${ordinal(every)} chunk boundary${grid}`;
}

function ordinal(number) {
  const tens = number % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[number % 10] || "th";
  return `${number}${suffix}`;
}

// Back to one line per chunk, as big as the chunks get before they split, staying
// where you are looking
function bindZoomLevel() {
  document.querySelector("#zoom-level").addEventListener("click", () => {
    const [h, v] = Map.instance.centre();
    Map.recenter(h, v, Map.instance.zoomFor(1));
  });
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
    Filter.search(input.value);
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
  on("#setting-follow-dimension", "change", (evt) => Settings.set("followDimension", evt.target.checked));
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

  document.querySelector("#readout-coords").addEventListener("click", () => Here.centre());

  Here.onChange(() => {
    renderHereNote();
    renderHereRow();
    renderHereReadout();
    if (Settings.get("pointOrder") === "here") {
      renderPoints();
    }
  });

  // The note carries how long ago it was set, which goes stale on its own
  setInterval(renderHereNote, 5000);
  renderHereNote();
  renderHereRow();
  renderHereReadout();
}

// Up beside the tools: where you are, and whatever else is being said about
// you. It is about you rather than about any one place on the map, so it sits
// in the chrome instead of out on the canvas.
function renderHereReadout() {
  const bar = document.querySelector("#here-readout");
  if (!bar) {
    return;
  }

  bar.classList.toggle("hidden", !Here.known);
  if (!Here.known) {
    return;
  }

  document.querySelector("#readout-coords").textContent = Here.coordsText();

  // The coordinates are that map's, not this one's, which is worth saying
  const elsewhere = document.querySelector("#readout-elsewhere");
  elsewhere.textContent = Here.onThisMap ? "" : `on ${Here.state.map}`;

  const host = document.querySelector("#readout-details");
  host.innerHTML = "";
  detailChips(Here.details).forEach((chip) => host.appendChild(chip));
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

// Whatever is being streamed into the world right now. Nothing is edited
// here - a row is somewhere to look, and a way to go and see it.
function bindEntities() {
  const search = document.querySelector("#entity-search");
  // The search lives with the entities rather than here: the list is not the
  // only thing that answers to it, since the map fades whatever it leaves out
  search.addEventListener("input", () => {
    Entities.look(search.value);
    renderWatches();
  });

  document.querySelector("#entity-watch-add").addEventListener("click", () => {
    Alerts.prepare();
    Entities.watchFor(search.value);
  });

  // Moving changes what a search measured from you finds, even with no new
  // list to say so
  Here.onChange(() => Entities.lookingFromYou && renderEntities());

  Entities.onChange(renderEntities);
  bindEntityKinds();

  // Laying a map over this one can bring entities into view, or take them away
  Overlay.onChange(renderEntities);

  // The note carries how long ago the list arrived, which goes stale on its own
  setInterval(renderEntityNote, 5000);
  renderEntities();
}

// Stream is the world's, and goes to whatever is sending: ticked, the game
// sends that kind; unticked, it sends none of it. Show is this page's own, and
// only decides what is drawn on the map.
function bindEntityKinds() {
  document.querySelectorAll("[data-stream]").forEach((box) => {
    box.addEventListener("change", () => {
      const kind = box.dataset.stream;
      Entities.stream(kind, box.checked).catch((error) =>
        Toast.error(`Could not change what is streamed. ${error.message}`));
    });
  });

  document.querySelectorAll("[data-show]").forEach((box) => {
    box.addEventListener("change", () => Settings.set(showSetting(box.dataset.show), box.checked));
  });
}

function showSetting(kind) {
  return { mob: "showMobs", item: "showItems", other: "showOther" }[kind];
}

function syncEntityKinds() {
  Entities.kinds.forEach((kind) => {
    const stream = document.querySelector(`#stream-${kind}`);
    const show = document.querySelector(`#show-${kind}`);
    if (!stream || !show) {
      return;
    }
    stream.checked = Entities.streams(kind);
    show.checked = Entities.shows(kind);
  });
}

// The switches live in the panel, so it can always be opened to turn them
// back on. Turned off, the button is dimmed and there is nothing to search.
function showEntityPanel() {
  const button = document.querySelector(".map-tool[data-panel='#map-entities']");
  if (!button) {
    return;
  }

  button.classList.toggle("off", !Entities.listening);
  document.querySelector("#entity-search").classList.toggle("hidden", !Entities.listening);
  document.querySelector("#entity-watch").classList.toggle("hidden", !Entities.listening);
}

function renderEntities() {
  const host = document.querySelector("#entity-list");
  if (!host) {
    return;
  }
  syncEntityKinds();
  showEntityPanel();
  renderEntityNote();
  host.innerHTML = "";

  const matches = Entities.shown.filter((entity) => Entities.matches(entity));

  // With nothing to list, the note above has already said why
  if (matches.length === 0) {
    if (Entities.looking) {
      const empty = document.createElement("p");
      empty.className = "point-empty";
      empty.textContent = "Nothing matches that.";
      host.appendChild(empty);
    }
    return;
  }

  matches.forEach((entity) => host.appendChild(entityRow(entity)));
}

function renderEntityNote() {
  const note = document.querySelector("#entity-note");
  if (!note) {
    return;
  }

  if (!Entities.listening) {
    note.textContent = "Nothing is being streamed. Tick what you want the game to send.";
    return;
  }

  if (!Entities.known) {
    note.textContent = "Nothing is streaming entities.";
    return;
  }

  if (!Entities.fresh) {
    note.textContent = `Nothing since ${describeAge(Entities.age)} — out of date, so they are off the map.`;
    return;
  }

  const count = Entities.shown.length;
  const missing = Entities.list.filter((entity) => Entities.streamed(entity)).length - count;
  const elsewhere = missing > 0 ? `, ${missing} on maps not shown here` : "";
  // Still listed when they are turned off - the switch is about the map, and
  // a list you cannot see is no way to find out what is out there
  const hidden = Entities.shown.filter((entity) => !Entities.drawn(entity)).length;
  const drawn = hidden === 0 ? "" : `, ${hidden} hidden on the map`;

  note.textContent = `${count} being streamed${elsewhere}, ${describeAge(Entities.age)}${drawn}.`;
}

// Set here or in game, and taken away by the game once said. The list is
// whatever the world last said it was, so it is redrawn from that and never
// changed here ahead of the world agreeing.
function bindReminders() {
  const form = document.querySelector("#reminder-form");
  const search = document.querySelector("#reminder-search");
  const message = document.querySelector("#reminder-message");
  const error = document.querySelector("#reminder-error");

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    error.textContent = "";

    Reminders.add(search.value, message.value)
      .then(() => {
        search.value = "";
        message.value = "";
        Toast.info("The game will say it the next time that search finds something");
      })
      .catch((failure) => (error.textContent = failure.message));
  });

  document.querySelector("#reminder-use-search").addEventListener("click", () => {
    search.value = document.querySelector("#entity-search").value.trim();
    (search.value ? message : search).focus();
  });

  Reminders.onChange(renderReminders);
  renderReminders();
}

function renderReminders() {
  const host = document.querySelector("#reminder-list");
  host.innerHTML = "";

  if (Reminders.list.length === 0) {
    const empty = document.createElement("p");
    empty.className = "point-empty";
    empty.textContent = "No reminders waiting.";
    host.appendChild(empty);
    return;
  }

  Reminders.list.forEach((reminder) => {
    const row = document.createElement("div");
    row.className = "reminder-row";

    const said = document.createElement("div");
    said.className = "reminder-message";
    said.textContent = `\u{1F514} ${reminder.message}`;

    const when = document.createElement("div");
    when.className = "reminder-search";
    when.append("when ");
    const code = document.createElement("code");
    code.textContent = reminder.search;
    when.appendChild(code);

    const text = document.createElement("div");
    text.className = "reminder-text";
    text.append(said, when);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "reminder-remove";
    remove.textContent = "\u00d7";
    remove.title = "Cancel this reminder";
    remove.setAttribute("aria-label", `Cancel "${reminder.message}"`);
    remove.addEventListener("click", () =>
      Reminders.remove(reminder.id).catch((failure) =>
        Toast.error(`Could not cancel it. ${failure.message}`)));

    row.append(text, remove);
    host.appendChild(row);
  });
}

// The searches being watched, each with a way to stop, and the button to
// watch the one typed in - unless it is blank or already watched
function renderWatches() {
  const host = document.querySelector("#entity-watches");
  host.innerHTML = "";

  Entities.watches.forEach((watch) => {
    const chip = document.createElement("span");
    chip.className = "entity-watch-chip";
    chip.append(`\u{1F514} ${watch}`);

    const stop = document.createElement("button");
    stop.type = "button";
    stop.textContent = "\u00d7";
    stop.title = "Stop watching";
    stop.addEventListener("click", () => Entities.unwatch(watch));
    chip.appendChild(stop);

    host.appendChild(chip);
  });

  const typed = document.querySelector("#entity-search").value.trim();
  document.querySelector("#entity-watch-add").disabled = !typed || Entities.watches.includes(typed);
}

function entityRow(entity) {
  const row = document.createElement("div");
  row.className = "point-row";

  const swatch = document.createElement("span");
  // The same shape it has on the map
  swatch.className = `entity-swatch ${Entities.kindOf(entity)}`;
  swatch.style.backgroundColor = Entities.color(entity);
  row.appendChild(swatch);

  const label = document.createElement("button");
  label.type = "button";
  label.className = "point-label";
  label.title = "Centre on this";
  label.addEventListener("click", () => Entities.jump(entity));

  const name = document.createElement("span");
  name.className = "point-name";
  name.textContent = Entities.title(entity);
  label.appendChild(name);

  const coords = document.createElement("span");
  coords.className = "point-coords";
  coords.textContent = Entities.coordsText(entity);
  label.appendChild(coords);

  // Whatever else the sender said about it, each on its own chip so a long
  // run of them wraps rather than running off the side
  const extras = detailChips(Entities.details(entity));
  if (extras.length) {
    const host = document.createElement("span");
    host.className = "entity-details";

    extras.forEach((chip) => host.appendChild(chip));
    label.appendChild(host);
  }

  const distance = Entities.distance(entity);
  const detail = [
    Entities.subtitle(entity),
    Entities.elsewhere(entity) ? `on ${entity.map}` : null,
    distance === null ? null : `${Math.round(distance)} blocks away`,
  ]
    .filter(Boolean)
    .join(" · ");
  if (detail) {
    const notes = document.createElement("span");
    notes.className = "point-notes";
    notes.textContent = detail;
    label.appendChild(notes);
  }

  // What else it answers to in the search, so the words are there to see
  const tags = document.createElement("span");
  tags.className = "point-notes entity-tags";
  tags.textContent = Entities.tags(entity).join(" · ");
  label.appendChild(tags);

  row.appendChild(label);
  return row;
}

// The world's maps side by side along the toolbar: a name to open that map,
// and beside each of the others whether its points are laid over this one
function bindOverlay() {
  Overlay.onChange(renderMapSwitch);
  Point.onChange(renderMapSwitch);
  onShowMap(() => {
    renderMapSwitch();
    renderPlanes();
    document.querySelector("#edit-map").href = `/map/${encodeURIComponent(map.key)}/edit`;
  });
  renderMapSwitch();
}

function renderMapSwitch() {
  const host = document.querySelector("#map-switch");
  const maps = map.worldMaps || [];
  host.classList.toggle("hidden", maps.length < 2);
  host.innerHTML = "";

  maps.forEach((other) => {
    const current = other.id === map.id;
    const item = document.createElement("span");
    item.className = current ? "switch-map current" : "switch-map";

    // A button, not a link: the page swaps maps in place and never leaves
    const swap = document.createElement("button");
    swap.type = "button";
    swap.className = "switch-name";
    swap.textContent = other.name;
    swap.title = current ? `Showing the ${other.name}` : `Swap to the ${other.name}`;
    if (current) {
      swap.setAttribute("aria-current", "true");
    } else {
      swap.addEventListener("click", () => showMap(other));
    }
    item.appendChild(swap);

    if (!current) {
      item.appendChild(overlayToggle(other));
    }
    host.appendChild(item);
  });
}

function overlayToggle(other) {
  const shown = Overlay.showing(other.friendly_url);
  const scale = other.scale === map.scale ? "" : `, scaled ×${describeFactor(other.scale / map.scale)}`;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "switch-show";
  toggle.setAttribute("aria-pressed", String(shown));
  toggle.textContent = shown ? "\u25C9" : "\u25CB";
  toggle.title = `${shown ? "Hide" : "Show"} the ${other.name}'s points on this map${scale}`;
  toggle.addEventListener("click", () => Overlay.toggle(other.friendly_url));

  return toggle;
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
  set("#setting-follow-dimension", "checked", values.followDimension);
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

  const matches = orderedPoints().filter((point) => Filter.found(point));

  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "point-empty";
    empty.textContent = Filter.searching ? "Nothing matches that." : "No points yet.";
    host.appendChild(empty);
    return;
  }

  matches.forEach((point) => host.appendChild(pointRow(point)));
}

function renderShapes() {
  const host = document.querySelector("#shape-list");
  host.innerHTML = "";

  const matches = Shape.shapes.filter((shape) =>
    Filter.answers(`${shape.name} ${shape.notes} ${shape.summary()}`),
  );

  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "point-empty";
    empty.textContent = Filter.searching ? "No shapes match that." : "No shapes yet.";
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

function pointRow(point) {
  const hidden = Hidden.point(point.id);
  const tracked = Tracked.point(point.id);
  const row = document.createElement("div");
  row.className = `point-row${Filter.faded(point) ? " dimmed" : ""}${hidden ? " off" : ""}${tracked ? " tracked" : ""}`;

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
  if (tracked) {
    const mark = document.createElement("span");
    mark.className = "tracked-marker";
    mark.textContent = "◎";
    mark.title = "tracked";
    name.prepend(mark);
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
      ["◎", tracked ? "Stop tracking" : "Track: always show its name and how far away it is", () => Tracked.togglePoint(point.id)],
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

// A name and a value apiece. Nothing here knows what any of them mean, so
// they are shown exactly as they were sent.
function detailChips(pairs) {
  return pairs.map(([key, text]) => {
    const chip = document.createElement("span");
    chip.className = "entity-detail";
    chip.append(key);

    const value = document.createElement("b");
    value.textContent = text;
    chip.appendChild(value);

    return chip;
  });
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
