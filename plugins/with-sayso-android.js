// Lets an NFC sticker holding a sayso:// link open the app directly, and
// compresses native libraries so the install file stays under 100 MB.
const { withAndroidManifest, withGradleProperties, AndroidConfig } = require("expo/config-plugins");

module.exports = (config) =>
  withAndroidManifest(withPackedLibraries(config), (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    const filters = (activity["intent-filter"] ??= []);
    const action = "android.nfc.action.NDEF_DISCOVERED";
    if (!filters.some((f) => f.action?.some((a) => a.$["android:name"] === action)))
      filters.push({
        action: [{ $: { "android:name": action } }],
        category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
        data: [{ $: { "android:scheme": "sayso" } }],
      });
    return mod;
  });

const withPackedLibraries = (config) =>
  withGradleProperties(config, (mod) => {
    const key = "expo.useLegacyPackaging";
    mod.modResults = mod.modResults.filter((item) => item.key !== key);
    mod.modResults.push({ type: "property", key, value: "true" });
    return mod;
  });
