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
