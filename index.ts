import { registerRootComponent } from "expo";
import { Platform } from "react-native";
import App from "./App";
import { installPwa } from "./src/lib/pwa";

if (Platform.OS === "web") installPwa();
registerRootComponent(App);
