// Per-skill checks. Sources:
//   spec:   https://agentskills.io/specification
//   claude: https://code.claude.com/docs/en/skills
//   quick_validate.py from the skill-creator plugin
// Only the frontmatter keys checked here are parsed. Full YAML syntax is left to `claude plugin validate`.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const MAX_LINES = 500; // claude, spec: "under 500 lines"
const MAX_NAME = 64; // spec
const MAX_DESCRIPTION = 1024; // spec
const MAX_COMPATIBILITY = 500; // spec

// Returns the value of a top-level frontmatter key, or undefined if the key is absent.
function readScalar(frontmatter, key) {
  const start = frontmatter.findIndex((line) => line === `${key}:` || line.startsWith(`${key}: `));
  if (start === -1) return undefined;
  const first = frontmatter[start].slice(key.length + 1).trim();
  const rest = [];
  for (const line of frontmatter.slice(start + 1)) {
    if (line.trim() !== "" && !/^\s/.test(line)) break;
    rest.push(line.trim());
  }

  const fold = (lines) => lines.join("\n").trim().replace(/([^\n])\n(?!\n)/g, "$1 ").replace(/\n\n/g, "\n");
  if (/^[|>][-+0-9]*$/.test(first)) {
    return { value: first.startsWith(">") ? fold(rest) : rest.join("\n").trim(), plain: false };
  }
  const flow = fold([first, ...rest]);
  if (flow.startsWith('"')) return { value: flow.slice(1, flow.lastIndexOf('"')).replace(/\\(.)/g, "$1"), plain: false };
  if (flow.startsWith("'")) return { value: flow.slice(1, flow.lastIndexOf("'")).replaceAll("''", "'"), plain: false };
  return { value: flow.replace(/(^|\s)#.*$/, "").trim(), plain: true };
}

// Targets of inline Markdown links outside code, without URLs, anchors and variables.
function relativeLinks(body) {
  const prose = body.replace(/^ *(```|~~~)[\s\S]*?^ *\1.*$/gm, "").replace(/`[^`\n]*`/g, "");
  return [...prose.matchAll(/\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)]
    .map((match) => match[1])
    .filter((target) => !/^([a-z][a-z0-9+.-]*:|#|\/|\$)/i.test(target))
    .map((target) => decodeURI(target.split("#")[0]));
}

// Returns one "file: item: reason" string per failure, relative to the skill directory.
export function checkSkill(skillsDir, directory) {
  const skillDir = join(skillsDir, directory);
  const path = join(skillDir, "SKILL.md");
  if (!existsSync(path)) return ["SKILL.md: file: missing"];

  const errors = [];
  const fail = (item, reason) => errors.push(`SKILL.md: ${item}: ${reason}`);
  const lines = readFileSync(path, "utf8").replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  if (lines.length >= MAX_LINES) fail("lines", `${lines.length} lines, must be under ${MAX_LINES}`);

  const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
  if (end === -1) {
    fail("frontmatter", "no --- block at the top of the file");
    return errors;
  }
  const frontmatter = lines.slice(1, end);

  const read = (key, max) => {
    const scalar = readScalar(frontmatter, key);
    if (scalar === undefined) return undefined;
    // `claude plugin validate` accepts this, but it is not valid YAML.
    if (scalar.plain && /:(\s|$)/.test(scalar.value)) fail(key, 'unquoted value contains ": ", which is invalid YAML');
    const length = [...scalar.value].length;
    if (length > max) fail(key, `${length} characters, maximum is ${max}`);
    return scalar.value;
  };

  const name = read("name", MAX_NAME);
  if (!name) {
    fail("name", "required");
  } else {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) fail("name", `"${name}" is not kebab-case`);
    if (name !== directory) fail("name", `"${name}" does not match the directory "${directory}"`);
  }

  const description = read("description", MAX_DESCRIPTION);
  if (!description) fail("description", "required");
  else if (/[<>]/.test(description)) fail("description", "contains an angle bracket (< or >)");

  read("compatibility", MAX_COMPATIBILITY);

  for (const target of relativeLinks(lines.slice(end + 1).join("\n"))) {
    if (!existsSync(resolve(skillDir, target))) fail("link", `${target} does not exist`);
  }
  return errors;
}
