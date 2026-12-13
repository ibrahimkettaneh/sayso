import { useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import { Copy, QrCode } from "lucide-react";
import { Button, Card } from "../ui";

/** The address of one page of this very site, wherever it is hosted. */
const pageLink = (slug: string) =>
  `${location.origin}${location.pathname}?open=${slug}`;

function QR({ text }: { text: string }) {
  const { path, size } = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(text);
    code.make();
    const count = code.getModuleCount();
    let d = "";
    for (let r = 0; r < count; r++)
      for (let c = 0; c < count; c++)
        if (code.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
    return { path: d, size: count + 4 };
  }, [text]);
  return (
    <svg
      width={220}
      height={220}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="QR code for this page"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** A sticker (a printed QR code, or an NFC sticker holding the link) that opens one page of the board. */
export function StickerMaker({
  label,
  slug,
}: {
  /** The page open behind Settings. */
  label: string;
  slug: string | null;
}) {
  const [showCode, setShowCode] = useState(false);
  const [notice, setNotice] = useState("");
  return (
    <Card className="flex flex-col gap-3">
      <h3 className="font-semibold text-[#31513d]">Stickers</h3>
      <p className="text-sm leading-6 text-[#65775b]">
        Put a sticker where a page is needed: Food on the fridge, Places by the
        front door. Point a phone&rsquo;s camera at the printed code and it
        opens that page. A sticker only opens a page. It never says anything.
      </p>
      {slug ? (
        <>
          <p className="text-base font-semibold text-black">
            This sticker will open: {label}
          </p>
          <p className="text-xs text-[#65705f]">
            To choose another page, close Settings, open that page, and come
            back.
          </p>
          <Button variant="outline" onPress={() => setShowCode((old) => !old)}>
            <QrCode size={18} />
            {showCode ? "Hide the QR code" : "Show a QR code to print"}
          </Button>
          {showCode && (
            <div className="flex flex-col items-center gap-2">
              <QR text={pageLink(slug)} />
              <p className="select-all break-all text-center text-xs text-[#65705f]">
                {pageLink(slug)}
              </p>
              <p className="text-center text-xs leading-5 text-[#65705f]">
                Take a screenshot and print it. The same link can also be
                written to an NFC sticker with any NFC writing app.
              </p>
              <Button
                variant="ghost"
                onPress={() =>
                  void navigator.clipboard
                    ?.writeText(pageLink(slug))
                    .then(() => setNotice("Link copied."))
                    .catch(() =>
                      setNotice(
                        "Could not copy. Select the link above instead.",
                      ),
                    )
                }
              >
                <Copy size={18} />
                Copy the link
              </Button>
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-[#65705f]">
          Close Settings and open the page the sticker should lead to, then come
          back here.
        </p>
      )}
      {!!notice && (
        <p aria-live="polite" className="text-sm text-black">
          {notice}
        </p>
      )}
    </Card>
  );
}
