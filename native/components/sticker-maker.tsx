import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import qrcode from "qrcode-generator";
import { Nfc, QrCode } from "lucide-react-native";
import { SaysoNative } from "../../modules/sayso-native";
import { appLink, webLink } from "../../shared/links";
import { Button, Card, Text } from "./ui";

const green = "#214f40";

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
    <Svg
      width={220}
      height={220}
      viewBox={`0 0 ${size} ${size}`}
      accessibilityLabel="QR code for this page"
    >
      <Rect width={size} height={size} fill="#fff" />
      <Path d={path} fill="#000" />
    </Svg>
  );
}

/** A sticker (NFC or printed QR) that opens one page of the board. */
export function StickerMaker({
  label,
  slug,
}: {
  /** The page open behind Settings. */
  label: string;
  slug: string | null;
}) {
  const [nfc, setNfc] = useState<"on" | "off" | "none">("none");
  const [writing, setWriting] = useState(false);
  const [notice, setNotice] = useState("");
  const [showCode, setShowCode] = useState(false);
  useEffect(() => {
    void SaysoNative?.nfcState().then(setNfc).catch(() => {});
    return () => void SaysoNative?.cancelWrite().catch(() => {});
  }, []);

  async function write() {
    if (!slug || !SaysoNative) return;
    setNotice("");
    setWriting(true);
    try {
      await SaysoNative.writeTag(appLink(slug));
      setNotice(`Done. Touch the phone to that sticker to open ${label}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (!/cancel/i.test(message))
        setNotice(message || "The sticker could not be written.");
    } finally {
      setWriting(false);
    }
  }

  return (
    <Card className="gap-3 bg-white">
      <Text className="font-semibold text-[#31513d]">Stickers</Text>
      <Text className="text-sm leading-6 text-[#65775b]">
        Put a sticker where a page is needed: Food on the fridge, Places by the
        front door. An NFC sticker opens its page when the phone touches it; a
        printed QR code opens it when a phone&rsquo;s camera scans it. A
        sticker only opens a page. It never says anything.
      </Text>
      {slug ? (
        <>
          <Text className="text-base font-semibold text-black">
            This sticker will open: {label}
          </Text>
          <Text className="text-xs text-[#65705f]">
            To choose another page, close Settings, open that page, and come
            back.
          </Text>
          {nfc !== "none" &&
            (writing ? (
              <>
                <Text
                  accessibilityLiveRegion="polite"
                  className="text-base text-black"
                >
                  Hold a blank NFC sticker against the back of the phone.
                </Text>
                <Button
                  variant="outline"
                  onPress={() => void SaysoNative?.cancelWrite()}
                >
                  <Text>Cancel</Text>
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                disabled={nfc === "off"}
                onPress={() => void write()}
              >
                <Nfc size={18} color={green} />
                <Text>Write an NFC sticker</Text>
              </Button>
            ))}
          {!!SaysoNative && nfc === "none" && (
            <Text className="text-xs text-[#65705f]">
              This phone has no NFC, so it can make QR codes only.
            </Text>
          )}
          {nfc === "off" && (
            <Text className="text-xs text-[#65705f]">
              NFC is switched off in the phone&rsquo;s own settings.
            </Text>
          )}
          <Button variant="outline" onPress={() => setShowCode((old) => !old)}>
            <QrCode size={18} color={green} />
            <Text>{showCode ? "Hide the QR code" : "Show a QR code to print"}</Text>
          </Button>
          {showCode && (
            <View className="items-center gap-2">
              <QR text={webLink(slug)} />
              <Text selectable className="text-center text-xs text-[#65705f]">
                {webLink(slug)}
              </Text>
              <Text className="text-center text-xs leading-5 text-[#65705f]">
                Take a screenshot and print it. Any phone&rsquo;s camera can
                scan it; it opens this page in the web version of Sayso.
              </Text>
            </View>
          )}
        </>
      ) : (
        <Text className="text-sm text-[#65705f]">
          Close Settings and open the page the sticker should lead to, then
          come back here.
        </Text>
      )}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-black">
          {notice}
        </Text>
      )}
    </Card>
  );
}
