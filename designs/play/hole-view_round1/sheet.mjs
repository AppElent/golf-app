// Contact sheets of the screenshots: node sheet.mjs <work folder> <out.jpg> <board> [board …]
import { join } from "node:path";
import sharp from "sharp";
const [work, out, ...names] = process.argv.slice(2);
const H = 1000;
const tiles = await Promise.all(names.map((n) => sharp(join(work, "shots/light", `${n}.jpg`)).resize({ height: H, withoutEnlargement: true }).toBuffer({ resolveWithObject: true })));
let left = 16;
const layers = tiles.map(({ data, info }) => { const at = { input: data, left, top: 16 }; left += info.width + 16; return at; });
await sharp({ create: { width: left, height: H + 32, channels: 3, background: "#d9ddd6" } }).composite(layers).jpeg({ quality: 82 }).toFile(out);
