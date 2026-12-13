import { createApi } from "../../shared/api";

/** The typed server caller, on the browser's fetch. */
export const callServer = createApi((url, init) => fetch(url, init));
