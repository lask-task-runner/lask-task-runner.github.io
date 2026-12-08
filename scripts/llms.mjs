// Write llms.txt and llms-full.txt for one version of the site: an index
// for coding agents, and the pages an agent needs to write Lask in one
// file. https://llmstxt.org/ describes the format.
//
//   node scripts/llms.mjs <docs dir> <out dir> <version>
//
// build-versions.mjs runs it, from this checkout, for every version, after
// that version's pages are generated, so a frozen version gets its own
// copies, listing only the pages it has.

import fs from "node:fs";
import path from "node:path";

const [docs, out, version] = process.argv.slice(2);
if (!docs || !out || !version) {
  console.error("usage: node scripts/llms.mjs <docs dir> <out dir> <version>");
  process.exit(1);
}

const SITE = `https://lask-task-runner.github.io/${version}`;
const has = (page) => fs.existsSync(path.join(docs, `${page}.md`));
const url = (page) => `${SITE}/${page.replace(/(^|\/)index$/, "$1")}`;

// The index, in the order an agent new to a project needs it. A page this
// version does not have is left out.
const SECTIONS = [
  ["Start here", [
    ["guide/agents", "Using Lask with coding agents", "the loop an agent follows, the Claude Code plugin, and instructions for other agents"],
    ["reference/quick-reference", "Quick reference", "the whole language and CLI on one page"],
    ["guide/concepts", "Core concepts", "check, sync and the lock file, environments, and what a container can reach"],
    ["guide/security", "Security model", "what within, access and egress protect against, and what they do not"],
  ]],
  ["Guides", [
    ["guide/why-lask", "Why Lask", "what Lask is for, and how it compares to make, Taskfile and Dagger"],
    ["guide/getting-started", "Getting started", "from installing Lask to a first task"],
    ["guide/first-task-file", "Your first real task file", "a CI task built step by step"],
    ["guide/ci", "Running in CI", "the same tasks in GitHub Actions and other CI"],
    ["guide/troubleshooting", "Troubleshooting", "common errors and what to do"],
    ["guide/migration/from-make", "Migrating from Make", "a Makefile, target by target"],
    ["guide/migration/from-github-actions", "Migrating from GitHub Actions", "a workflow, step by step"],
  ]],
  ["Reference", [
    ["language/index", "Language guide", "one runnable topic at a time"],
    ["examples/index", "Examples", "whole projects"],
    ["reference/spec", "Language specification", "the full definition; chapter 10 covers environments and access constraints, chapter 14 every error code"],
  ]],
];

const index =
  `# Lask\n\n` +
  `> A task runner for projects where coding agents write the tasks. Tasks are typed functions in main.lask; ` +
  `each command runs in a container image pinned by digest, and within/access state what each task may reach ` +
  `(files, network destinations, secrets, the host). \`lask check\` proves the whole file stays inside those bounds before anything runs.\n\n` +
  `This is the documentation of Lask ${version}. When working in a Lask project: list its tasks with \`lask run --help\`, ` +
  `run \`lask check\` after every edit to a .lask file, and run tasks with \`lask run <task>\`. ` +
  `Do not widen a \`within\` or an \`access\` declaration, or add \`#local\`, a volume, an egress entry or a secret, to make \`lask check\` pass: ` +
  `say what the task needs and ask the user.\n\n` +
  SECTIONS.map(([title, pages]) =>
    `## ${title}\n\n` +
    pages.filter(([p]) => has(p)).map(([p, name, what]) => `- [${name}](${url(p)}): ${what}`).join("\n") + "\n",
  ).join("\n") +
  `\n## Optional\n\n- [llms-full.txt](${SITE}/llms-full.txt): the pages under "Start here" in one file\n`;

// The pages under "Start here", in one file, their links made absolute.
const absolute = (md, page) =>
  md.replace(/\]\((\.{1,2}\/[^)\s]*|\/[^)\s]*)\)/g, (m, target) => {
    if (target.startsWith("/")) return `](${SITE}${target})`;
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(page), target));
    return `](${SITE}/${resolved})`;
  });
const stripFrontmatter = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, "");

const full =
  `# Lask ${version}: the reference for agents\n\n` +
  `The quick reference, the core concepts, the security model and the guide for agents, in one file. ` +
  `Index: ${SITE}/llms.txt\n\n` +
  SECTIONS[0][1].filter(([p]) => has(p)).map(([p]) =>
    `<!-- ${url(p)} -->\n\n` + absolute(stripFrontmatter(fs.readFileSync(path.join(docs, `${p}.md`), "utf8")), p).trim() + "\n",
  ).join("\n");

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "llms.txt"), index);
fs.writeFileSync(path.join(out, "llms-full.txt"), full);
console.log(`llms: ${version}: llms.txt and llms-full.txt`);
