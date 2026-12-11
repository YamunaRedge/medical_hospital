// One-off M6 restore: copies every message key that exists in the 9 Nov M6 snapshot (git 0c7fd7c) but is
// missing now into packages/ui/messages/{te,en}.json. Existing keys are never changed. Text is inserted
// (the files contain a few duplicate keys, so they are not parsed and rewritten).
//   node scripts/m6-restore-messages.mjs [--dry]
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const SNAP = "0c7fd7c";
const dry = process.argv.includes("--dry");
const fmt = (v, ind) => {
  if (Array.isArray(v) && v.every((x) => x === null || typeof x !== "object")) return `[${v.map((x) => JSON.stringify(x)).join(", ")}]`;
  const inner = ind + "  ";
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const e = Object.entries(v);
    return e.length ? `{\n${e.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${fmt(x, inner)}`).join(",\n")}\n${ind}}` : "{}";
  }
  return JSON.stringify(v);
};

for (const lang of ["en", "te"]) {
  const path = `packages/ui/messages/${lang}.json`;
  const snap = JSON.parse(execFileSync("git", ["show", `${SNAP}:${path}`]).toString("utf8").replace(/^\uFEFF/, ""));
  let text = fs.readFileSync(path, "utf8");
  const now = JSON.parse(text.replace(/^\uFEFF/, ""));
  const added = [];
  for (const [ns, all] of Object.entries(snap)) {
    // The home page was redesigned after M6 (its featured-doctor carousel is gone): never restore home.*.
    if (ns === "home") continue;
    const keys = all;
    if (now[ns] === undefined) {
      text = text.replace(/\n}\s*$/, `,\n  ${JSON.stringify(ns)}: ${fmt(keys, "  ")}\n}\n`);
      added.push(ns);
      continue;
    }
    if (typeof keys !== "object" || Array.isArray(keys)) continue;
    const fresh = Object.entries(keys).filter(([k]) => now[ns][k] === undefined);
    if (!fresh.length) continue;
    const open = `\n  ${JSON.stringify(ns)}: {\n`;
    if (text.split(open).length !== 2) throw new Error(`${lang}: cannot find a single "${ns}" block`);
    text = text.replace(open, open + fresh.map(([k, v]) => `    ${JSON.stringify(k)}: ${fmt(v, "    ")},\n`).join(""));
    added.push(...fresh.map(([k]) => `${ns}.${k}`));
  }
  JSON.parse(text.replace(/^\uFEFF/, ""));
  if (!dry) fs.writeFileSync(path, text, "utf8");
  console.log(`${lang}: ${dry ? "would add" : "added"} ${added.length}: ${added.join(", ")}`);
}
