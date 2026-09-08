import Shape from "pages/coord_maps/shape";
import Modal from "components/modal";
import Toast from "components/toast";
import { saveShape, destroyShape } from "pages/coord_maps/actions";

const field = (id) => document.querySelector(`#${id}`);

export function initShapeForm() {
  document.querySelector("#new-shape").addEventListener("click", () => openShape(null));
  field("shape_kind").addEventListener("change", syncKind);
  field("shape_opacity").addEventListener("input", renderOpacity);
  document.querySelector(".delete-shape").addEventListener("click", () => {
    const shape = Shape.find(field("shape_id").value);
    Modal.hide();
    destroyShape(shape);
  });

  document.querySelector("#shape-form").addEventListener("submit", (evt) => {
    evt.preventDefault();
    submit();
  });
}

export function openShape(shape) {
  fill(shape);
  Modal.show("#new_shape");
}

function fill(shape) {
  field("shape_id").value = shape ? shape.id : "";
  field("shape_kind").value = shape ? shape.kind : "polygon";
  field("shape_name").value = shape ? shape.name : "";
  field("shape_notes").value = shape ? shape.notes : "";
  field("shape_color").value = shape ? shape.color : "#4488ff";
  field("shape_opacity").value = shape ? shape.opacity : 20;
  field("shape_definition").value = shape ? shape.definition : "";
  field("shape_closed").checked = shape ? shape.closed !== false : true;
  field("shape_show_coords").checked = !!shape?.show_coords;
  field("shape_center_x").value = shape?.center_x ?? "";
  field("shape_center_y").value = shape?.center_y ?? "";
  field("shape_center_z").value = shape?.center_z ?? "";
  field("shape_radius").value = shape?.radius ?? "";
  field("shape_extend_start").checked = !!shape?.extend_start;
  field("shape_extend_end").checked = !!shape?.extend_end;

  document.querySelector(".delete-shape").classList.toggle("hidden", !shape);
  renderOpacity();
  syncKind();
}

// The slider runs down to nothing, and its left hand end looks the same as any
// other step, so it says which one it is on
function renderOpacity() {
  const value = opacity();

  document.querySelector("#shape_opacity_value").textContent =
    value === 0 ? "— outline only, no fill" : `— ${value}%`;
}

function opacity() {
  const value = Number(field("shape_opacity").value);

  return Number.isFinite(value) ? value : 20;
}

// A circle is described by a centre and a radius; everything else is typed
// out, with the worked examples for whichever kind is being written
function syncKind() {
  const kind = field("shape_kind").value;

  document.querySelector(".shape-definition").classList.toggle("hidden", kind === "circle");
  document.querySelector(".shape-centre").classList.toggle("hidden", kind !== "circle");
  document.querySelector(".shape-polygon-options").classList.toggle("hidden", kind !== "polygon");
  document.querySelector(".shape-extends").classList.toggle("hidden", kind !== "vector");

  document
    .querySelectorAll("#shape-form [data-hint]")
    .forEach((hint) => hint.classList.toggle("hidden", hint.dataset.hint !== kind));
}

function submit() {
  const id = field("shape_id").value;
  const attrs = {
    kind: field("shape_kind").value,
    name: field("shape_name").value,
    notes: field("shape_notes").value,
    color: field("shape_color").value,
    opacity: opacity(),
    definition: field("shape_definition").value,
    closed: field("shape_closed").checked,
    show_coords: field("shape_show_coords").checked,
    center_x: field("shape_center_x").value,
    center_y: field("shape_center_y").value,
    center_z: field("shape_center_z").value,
    radius: field("shape_radius").value,
    extend_start: field("shape_extend_start").checked,
    extend_end: field("shape_extend_end").checked,
  };

  Modal.hide();
  saveShape(attrs, id || null)?.catch(() => {
    // The server explains what it could not read, and reopening the form keeps
    // the work rather than dropping it
    Toast.error("That shape could not be saved - check the coordinates.");
    openShape({ ...attrs, id: id || null });
  });
}
