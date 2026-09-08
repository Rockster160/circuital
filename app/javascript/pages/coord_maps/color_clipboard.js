import Toast from "components/toast";

// Carrying a colour from one thing to another.
//
// The last colour copied is kept here rather than only on the system
// clipboard, because reading that back needs a permission prompt and this is
// almost always a copy from one point to the next. It is still written out to
// the system clipboard so it can be pasted somewhere else entirely, and a
// paste falls back to reading it when nothing has been copied in here yet.
let stashed = null;

export function initColorClipboard() {
  document.querySelectorAll("[data-copy-color]").forEach((button) => {
    button.addEventListener("click", () => copyFrom(field(button, "copyColor")));
  });

  document.querySelectorAll("[data-paste-color]").forEach((button) => {
    button.addEventListener("click", () => pasteInto(field(button, "pasteColor")));
  });

  render();
}

function field(button, key) {
  return document.querySelector(button.dataset[key]);
}

function copyFrom(input) {
  if (!input) {
    return;
  }
  stashed = input.value;

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(stashed).catch(() => {
      // The stash is what the paste button actually uses
    });
  }

  render();
  Toast.info(`Copied ${stashed}`);
}

async function pasteInto(input) {
  if (!input) {
    return;
  }
  const color = normalise(stashed) || normalise(await readClipboard());

  if (!color) {
    return Toast.error("No colour to paste - copy one first.");
  }

  input.value = color;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function readClipboard() {
  if (!navigator.clipboard?.readText) {
    return Promise.resolve(null);
  }
  return navigator.clipboard.readText().catch(() => null);
}

// The colour input only holds #rrggbb, so shorthand is expanded and a name is
// handed to the browser to resolve
function normalise(text) {
  const value = String(text || "").trim();
  if (!value) {
    return null;
  }

  const hex = value.replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return `#${hex.split("").map((digit) => digit + digit).join("")}`.toLowerCase();
  }
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return `#${hex}`.toLowerCase();
  }

  const probe = document.createElement("input");
  probe.type = "color";
  probe.value = "#010203";
  probe.value = value;

  if (probe.value !== "#010203") {
    return probe.value;
  }
  // Unchanged, so either it was refused or it really is that colour
  return value.toLowerCase() === "#010203" ? "#010203" : null;
}

// The paste buttons wear the colour they would paste
function render() {
  document.querySelectorAll("[data-paste-color] .swatch").forEach((swatch) => {
    swatch.style.backgroundColor = stashed || "transparent";
    swatch.classList.toggle("empty", !stashed);
  });
}
