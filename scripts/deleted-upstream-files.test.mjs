import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";

// Upstream (agegr/pi-web) files this fork deleted: browser checks written for upstream UI the fork replaced (they never ran here and
// fail against it), and the GitHub Pages demo, a 70k-line copy of components/, hooks/ and lib/
// for a site this fork does not publish. A merge where upstream changed one of them
// brings it back as a modify/delete conflict that is easy to resolve the wrong way.
// A failure here means "take the deletion again", not "drop the path from this list".
const DELETED = [
  "demo",
  ".github/workflows/demo-pages.yml",
  "e2e/model-context.mjs",
  "e2e/model-discovery.mjs",
  "e2e/model-order.mjs",
  "e2e/model-selector.mjs",
  "e2e/session-navigation.mjs",
  "e2e/project-navigation.mjs",
  "e2e/streaming-metrics.mjs",
];

test("upstream files this fork deleted stay deleted", () => {
  const back = DELETED.filter((path) => existsSync(new URL(`../${path}`, import.meta.url)));
  assert.deepEqual(back, [], `an upstream merge brought these back; delete them again: ${back.join(", ")}`);
});
