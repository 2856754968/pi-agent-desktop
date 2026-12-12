import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

export { renderHook } from "./react-hook-shim.mjs";

const shim = fileURLToPath(new URL("./react-hook-shim.mjs", import.meta.url));
const i18n = fileURLToPath(new URL("../useI18n", import.meta.url)).replaceAll("\\", "/");

export function createHookLoader(url) {
  return createJiti(url, {
    tsconfigPaths: true,
    jsx: true,
    alias: {
      [i18n]: fileURLToPath(new URL("./i18n-stub.mjs", import.meta.url)),
      "react/jsx-runtime": shim,
      "react/jsx-dev-runtime": shim,
      react: shim,
    },
  });
}
