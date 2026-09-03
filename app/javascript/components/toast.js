// Small stack of transient messages in the corner of the screen.
//
// Writes used to fail silently into the console, which left the canvas showing
// a change the server had already rejected. Anything that talks to the server
// reports here instead.
export default class Toast {
  static #host = null;

  static get host() {
    if (!Toast.#host) {
      Toast.#host = document.createElement("div");
      Toast.#host.className = "toast-host";
      document.body.appendChild(Toast.#host);
    }
    return Toast.#host;
  }

  static show(message, { type = "info", duration = 4000 } = {}) {
    const el = document.createElement("div");
    el.className = `toast toast-${type}`;
    el.textContent = message;
    Toast.host.appendChild(el);

    const remove = () => el.remove();
    el.addEventListener("click", remove);
    setTimeout(remove, duration);
    return el;
  }

  static error(message) {
    return Toast.show(message, { type: "error", duration: 7000 });
  }

  static info(message) {
    return Toast.show(message, { type: "info" });
  }
}
