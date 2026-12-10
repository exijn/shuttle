import { readFileSync } from "node:fs";

const file = process.argv[2];
const buf = readFileSync(file);
// GLB header: magic(4) version(4) length(4), then chunks: length(4) type(4) data(...)
let offset = 12;
let json = null;
while (offset < buf.length) {
  const chunkLength = buf.readUInt32LE(offset);
  const chunkType = buf.toString("ascii", offset + 4, offset + 8);
  const chunkData = buf.subarray(offset + 8, offset + 8 + chunkLength);
  if (chunkType === "JSON") json = JSON.parse(chunkData.toString("utf8"));
  offset += 8 + chunkLength;
}

console.log("NODES:");
for (const n of json.nodes ?? []) {
  console.log(` - ${n.name ?? "(unnamed)"} children=${JSON.stringify(n.children ?? [])} translation=${JSON.stringify(n.translation)} rotation=${JSON.stringify(n.rotation)}`);
}
console.log("\nSKINS:");
for (const s of json.skins ?? []) {
  console.log(` - joints=${JSON.stringify(s.joints)} skeleton=${s.skeleton}`);
}
console.log("\nANIMATIONS:");
for (const a of json.animations ?? []) {
  console.log(` - ${a.name}`);
}
