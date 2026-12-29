#!/usr/bin/env node
// Checks that the Claude Code and Cursor manifests describe the same plugin,
// and that every skills/*/SKILL.md keeps the limits `claude plugin validate` does not check.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkSkill } from "./lint-skill.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

const claude = read(".claude-plugin/plugin.json");
const cursor = read(".cursor-plugin/plugin.json");
const marketplaces = [".claude-plugin/marketplace.json", ".cursor-plugin/marketplace.json"];

const errors = [];
for (const key of ["name", "version", "description", "license"]) {
  if (claude[key] !== cursor[key]) {
    errors.push(`plugin.json: ${key}: .claude-plugin=${JSON.stringify(claude[key])} .cursor-plugin=${JSON.stringify(cursor[key])}`);
  }
}
for (const path of marketplaces) {
  const entry = read(path).plugins?.find((p) => p.name === claude.name);
  if (!entry) {
    errors.push(`${path}: plugins: no plugin named ${claude.name}`);
  } else if (entry.description !== claude.description) {
    errors.push(`${path}: description: differs from plugin.json`);
  }
}

const skillsDir = fileURLToPath(new URL("../skills", import.meta.url));
const skills = existsSync(skillsDir)
  ? readdirSync(skillsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  : [];
for (const { name } of skills) {
  errors.push(...checkSkill(skillsDir, name).map((error) => `skills/${name}/${error}`));
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`Manifests in sync: ${claude.name}@${claude.version}`);
console.log(`Skills checked: ${skills.length}`);
