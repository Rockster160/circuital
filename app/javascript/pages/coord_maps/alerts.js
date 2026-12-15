import Toast from "components/toast";

// Telling you something you were watching for has turned up, however you
// happen to be looking: the page flashes and chimes, a note goes up in the
// corner, and - when the browser has been allowed to - a notification goes up
// over whatever else is on the screen.
export default class Alerts {
  static #audio = null;

  // Asked when a watch is set up, since a browser only lets a page ask for
  // notifications in answer to a click
  static prepare() {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
    Alerts.wake();
  }

  // A page may only make a sound once it has been clicked on at some point,
  // which anyone setting up a watch has done. Before that it stays quiet.
  static async wake() {
    try {
      Alerts.#audio ||= new AudioContext();
      if (Alerts.#audio.state !== "running") {
        await Alerts.#audio.resume();
      }
    } catch {
      return null;
    }
    return Alerts.#audio.state === "running" ? Alerts.#audio : null;
  }

  static show({ title, detail, watch, uuid }) {
    const heading = `${title} spotted`;

    Toast.show(`${heading} — ${detail}`, { type: "alert", duration: 15000 });
    flash();
    chime();

    if ("Notification" in window && Notification.permission === "granted") {
      // The tag makes a second page saying the same thing replace the first
      // rather than stack up beside it
      new Notification(heading, { body: `${detail}\nWatching for: ${watch}`, tag: `${watch}|${uuid}` });
    }
  }

}

// Restarted on every alert, so two in a row flash twice
function flash() {
  document.body.classList.remove("alerting");
  void document.body.offsetWidth;
  document.body.classList.add("alerting");
}

// Two rising notes, quiet enough not to startle
async function chime() {
  const audio = await Alerts.wake();
  if (!audio) {
    return;
  }

  [660, 880].forEach((pitch, index) => {
    const start = audio.currentTime + index * 0.18;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.15, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.4);
  });
}
