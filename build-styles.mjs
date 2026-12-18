import { cpSync, readFileSync, writeFileSync } from "node:fs";

const SOURCE_STYLES_PATH = "./src/styles.css";
const OUTPUT_STYLES_PATH = "./dist/styles.css";
const SOURCE_ASSETS_PATH = "./assets";
const OUTPUT_ASSETS_PATH = "./dist/assets";

const entry = new URL(SOURCE_STYLES_PATH, import.meta.url);
// Publish a single CSS file even when the consumer has no CSS import resolver.
const css = readFileSync(entry, "utf8").replace(
  /^@import "(.+?)";$/gm,
  (_importRule, path) => readFileSync(new URL(path, entry), "utf8"),
);

writeFileSync(new URL(OUTPUT_STYLES_PATH, import.meta.url), css);

cpSync(
  new URL(SOURCE_ASSETS_PATH, entry),
  new URL(OUTPUT_ASSETS_PATH, import.meta.url),
  {
    recursive: true,
  },
);
