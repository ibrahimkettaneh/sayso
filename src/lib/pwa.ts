/** On the web: let the page be added to a home screen and work with the internet off. */
export function installPwa() {
  if (typeof document === "undefined") return;
  const add = (tag: string, attributes: Record<string, string>) => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    document.head.appendChild(element);
  };
  add("link", { rel: "manifest", href: "manifest.json" });
  add("link", { rel: "apple-touch-icon", href: "apple-touch-icon.png" });
  add("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
  add("meta", { name: "mobile-web-app-capable", content: "yes" });
  add("meta", { name: "apple-mobile-web-app-title", content: "Sayso" });
  add("meta", { name: "theme-color", content: "#214f40" });
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker
    .register("sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then((registration) => registration.active?.postMessage("fill"))
    .catch(() => {});
}
