import Point from "pages/coord_maps/point";
import Map from "pages/coord_maps/map";
import Modal from "components/modal";
import Overlay from "pages/coord_maps/overlay";
import describeAge from "pages/coord_maps/age";
import { connectPoints, disconnectPoints, copyText } from "pages/coord_maps/actions";

const COORD_FIELDS = ["x", "y", "z"];

// The parts of the point form that are not simply a field with a value.
export function initPointForm() {
  Point.onFormRender(render);

  document.querySelector("#add-connection").addEventListener("click", () => {
    const point = Point.find(document.querySelector("input#id").value);
    const target = Point.find(document.querySelector("#connect-target").value);
    if (!point || !target) {
      return;
    }

    connectPoints(point, target);
    Point.renderForm();
  });

  // Connecting or disconnecting comes back over the channel, so the open form
  // is redrawn from whatever the server ended up with
  Point.onChange(() => Modal.shown() && Point.renderForm());

  initReadout();
}

// The coordinates as they would be pasted into chat, following whatever is in
// the fields so there is always something to copy without a save first.
function initReadout() {
  const readout = document.querySelector("#coord-readout");

  COORD_FIELDS.forEach((axis) =>
    document.querySelector(`input#${axis}`).addEventListener("input", renderReadout),
  );

  readout.addEventListener("click", () => {
    const range = document.createRange();
    range.selectNodeContents(readout);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);

    copyText(readout.textContent);
  });
}

function renderReadout() {
  const map = Map.instance;
  const axes = map.hasElevation ? COORD_FIELDS : COORD_FIELDS.filter((axis) => map.axes.includes(axis));

  document.querySelector("#coord-readout").textContent = axes
    .map((axis) => {
      const raw = document.querySelector(`input#${axis}`).value.trim();
      const number = Number(raw);

      if (raw === "") {
        return "~";
      }
      return Number.isFinite(number) ? Math.round(number) : raw;
    })
    .join(" ");
}

function render(id) {
  const point = id && Point.find(id);

  renderTagSuggestions();
  renderReadout();
  document.querySelector("#point-created").textContent = createdLabel(point);
  document.querySelector("#point-converted").textContent = convertedLabel(point);

  // A point has to exist before anything can be joined to it
  document.querySelector(".connection-add").classList.toggle("hidden", !point);
  document.querySelector(".point-meta h4").classList.toggle("hidden", !point);

  renderConnectionTargets(point);
  renderConnections(point);
}

// A grave's label only says how long ago, so the form gives the actual time
function createdLabel(point) {
  if (!point?.grave || !point.createdAt) {
    return "";
  }
  const when = point.createdAt.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

  return `Died ${when} (${describeAge(point.age)})`;
}

// Where this point falls on each map laid over this one. One that is itself
// on an overlaid map says so, and where it lands on this one.
function convertedLabel(point) {
  if (!point) {
    return "";
  }
  if (point.overlay) {
    const here = [point.x, point.z].filter((value) => value !== null && value !== undefined);
    return `On the ${point.overlay.name} · ${Map.instance.name}: ${here.map(Math.round).join(", ")}`;
  }

  return Overlay.conversions()
    .map((entry) => {
      const across = [point.x, point.z]
        .filter((value) => value !== null && value !== undefined)
        .map((value) => Overlay.toSource(entry, value));

      return `${entry.name}: ${across.join(", ")}`;
    })
    .join("   ");
}

function renderTagSuggestions() {
  const host = document.querySelector("#tag-suggestions");
  const input = document.querySelector("input#tags");
  host.innerHTML = "";

  Point.allTags().forEach((tag) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag-chip";
    chip.textContent = tag;
    chip.addEventListener("click", () => {
      const current = input.value.split(",").map((entry) => entry.trim()).filter(Boolean);
      if (!current.includes(tag)) {
        current.push(tag);
      }
      input.value = current.join(", ");
    });
    host.appendChild(chip);
  });
}

function renderConnectionTargets(point) {
  const select = document.querySelector("#connect-target");
  select.innerHTML = "";
  if (!point) {
    return;
  }

  const taken = point.connections().map(({ other }) => other.id);
  // Only points on the same map can be joined
  const candidates = point.overlay ? Overlay.pointsOn(point.overlay.slug) : Point.points;
  const options = candidates
    .filter((other) => other.id !== point.id && !taken.includes(other.id))
    .sort((a, b) => (a.name || "~").localeCompare(b.name || "~"));

  if (options.length === 0) {
    select.appendChild(new Option("Nothing left to connect to", ""));
    return;
  }

  select.appendChild(new Option("Connect to…", ""));
  options.forEach((other) =>
    select.appendChild(new Option(`${other.name || "Unnamed"} (${other.copyText()})`, other.id)),
  );
}

function renderConnections(point) {
  const host = document.querySelector("#point-connections");
  host.innerHTML = "";
  if (!point) {
    return;
  }

  const connections = point.connections();
  if (connections.length === 0) {
    const empty = document.createElement("p");
    empty.className = "point-empty";
    empty.textContent = "No connections yet.";
    return host.appendChild(empty);
  }

  connections.forEach(({ other, outgoing }) => {
    const row = document.createElement("div");
    row.className = "connection";

    const label = document.createElement("span");
    label.textContent = `${outgoing ? "→" : "←"} ${
      other.name || other.copyText()
    } · ${Math.round(point.distanceTo(other)).toLocaleString()} blocks`;
    row.appendChild(label);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "tag-chip danger";
    remove.textContent = "remove";
    remove.addEventListener("click", () => {
      disconnectPoints(point, other, outgoing);
      row.remove();
    });
    row.appendChild(remove);

    host.appendChild(row);
  });
}
