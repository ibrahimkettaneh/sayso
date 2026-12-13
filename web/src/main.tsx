import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { unlockSpeech } from "./speech";
import "./styles.css";

// iPhone Safari lets a page speak only once a tap has started speech.
// The first tap anywhere does that, before any button's own handler runs.
const unlock = () => {
  unlockSpeech();
  removeEventListener("click", unlock, true);
  removeEventListener("keydown", unlock, true);
};
addEventListener("click", unlock, true);
addEventListener("keydown", unlock, true);
// Without a touch listener on the page, iPhone Safari never shows a button as pressed.
addEventListener("touchstart", () => {}, { passive: true });

// An iPhone locks its screen after thirty seconds without a touch. Someone
// building a message slowly, or holding the board up while they are asked a
// question, must not have it go dark. So the screen is kept on while Sayso is
// in use, and for five minutes after the last touch; then the phone's own
// lock takes over again, so a phone left on a table does not run flat.
const AWAKE_AFTER_TOUCH_MS = 5 * 60_000;
let awake: WakeLockSentinel | undefined;
let asking = false;
let idle: number | undefined;
const stayAwake = () => {
  window.clearTimeout(idle);
  idle = window.setTimeout(() => {
    void awake?.release().catch(() => {});
    awake = undefined;
  }, AWAKE_AFTER_TOUCH_MS);
  if (awake || asking || document.hidden || !("wakeLock" in navigator)) return;
  asking = true;
  navigator.wakeLock
    .request("screen")
    .then((sentinel) => {
      awake = sentinel;
      // The browser lets go whenever the page is hidden; ask again on return.
      sentinel.addEventListener("release", () => {
        if (awake === sentinel) awake = undefined;
      });
    })
    .catch(() => {})
    .finally(() => {
      asking = false;
    });
};
addEventListener("pointerdown", stayAwake, true);
addEventListener("keydown", stayAwake, true);
document.addEventListener("visibilitychange", stayAwake);
stayAwake();

// The iPhone keyboard covers the bottom of the page without resizing it.
// Track what is really visible so the app can fit itself above the keyboard.
const viewport = window.visualViewport;
if (viewport) {
  const fit = () => {
    document.documentElement.style.setProperty(
      "--visible-height",
      `${viewport.height}px`,
    );
    // Safari scrolls the page up to reveal a focused field; the app has already made room.
    if (viewport.offsetTop) window.scrollTo(0, 0);
  };
  viewport.addEventListener("resize", fit);
  viewport.addEventListener("scroll", fit);
  fit();
}

// Works with the internet off once it has been opened online.
if (
  "serviceWorker" in navigator &&
  window.isSecureContext &&
  import.meta.env.PROD
)
  navigator.serviceWorker
    .register("sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then((registration) => registration.active?.postMessage("fill"))
    .catch(() => {});

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
