#!/usr/bin/env node
// Checks that the Claude Code and Cursor manifests describe the same plugin.
import { readFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

const claude = read(".claude-plugin/plugin.json");
const cursor = read(".cursor-plugin/plugin.json");
const marketplaces = [".claude-plugin/marketplace.json", ".cursor-plugin/marketplace.json"];

const errors = [];
for (const key of ["name", "version", "description", "license"]) {
  if (claude[key] !== cursor[key]) {
    errors.push(`${key}: .claude-plugin=${JSON.stringify(claude[key])} .cursor-plugin=${JSON.stringify(cursor[key])}`);
  }
}
for (const path of marketplaces) {
  const entry = read(path).plugins?.find((p) => p.name === claude.name);
  if (!entry) {
    errors.push(`${path} has no plugin named ${claude.name}`);
  } else if (entry.description !== claude.description) {
    errors.push(`${path}: description differs from plugin.json`);
  }
}

if (errors.length > 0) {
  console.error(`Manifests are out of sync:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`Manifests in sync: ${claude.name}@${claude.version}`);
