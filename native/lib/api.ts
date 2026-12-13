import { fetch } from "expo/fetch";
import { createApi } from "../../shared/api";

/** The typed server caller, on Expo's fetch. */
export const callServer = createApi(fetch);
