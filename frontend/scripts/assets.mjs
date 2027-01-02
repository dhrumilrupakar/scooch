// The camera background model comes with an npm package; browsers need to fetch it from this site.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
const from = new URL("../node_modules/@mediapipe/selfie_segmentation/", import.meta.url), to = new URL("../public/segment/", import.meta.url);
mkdirSync(to, { recursive: true });
for (const file of readdirSync(from)) if (/^selfie_segmentation/.test(file)) copyFileSync(new URL(file, from), new URL(file, to));
