/** Where the web version lives. A printed QR code points here, so any phone can open a page. */
export const WEB_APP_URL = "https://ibrahimkettaneh.github.io/sayso-web/";

/** "Personal Care" -> "personal-care": the page name inside a link. */
export const pageSlug = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

/** Opens the installed app (what an NFC sticker holds). */
export const appLink = (slug: string) => `sayso://open/${slug}`;
/** Opens the web version in any browser (what a QR code holds). */
export const webLink = (slug: string) => `${WEB_APP_URL}?open=${slug}`;

/** The page a link asks for, or null when the link is not one of ours. */
export function parseLink(url: string): string | null {
  const match =
    /^sayso:\/\/open\/([a-z0-9-]{1,80})\/?$/i.exec(url.trim()) ??
    /^https?:\/\/[^?#]+\?(?:[^#]*&)?open=([a-z0-9-]{1,80})(?:[&#]|$)/i.exec(url.trim());
  return match ? match[1].toLowerCase() : null;
}
