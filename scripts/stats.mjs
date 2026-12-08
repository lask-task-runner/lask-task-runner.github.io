// How visitors move through the site, from GoatCounter's API: the visitors
// of the home page and of the pages it leads to, and of the clicks the pages
// count as events, for a period, and for the period of the same length
// before it. GoatCounter counts visitors, not page views.
//
//   GOATCOUNTER_SITE=https://<code>.goatcounter.com GOATCOUNTER_TOKEN=... \
//     node scripts/stats.mjs <start YYYY-MM-DD> <end YYYY-MM-DD>
//
// main.lask runs it in a container that reaches GoatCounter only (lask run
// stats). The token is an API token of the site, with the permission to
// read statistics (in GoatCounter: your user name → API).

const [start, end] = process.argv.slice(2);
const site = process.env.GOATCOUNTER_SITE;
const token = process.env.GOATCOUNTER_TOKEN;
if (!start || !end || !site || !token) {
  console.error("usage: GOATCOUNTER_SITE=... GOATCOUNTER_TOKEN=... node scripts/stats.mjs <start> <end>");
  process.exit(1);
}

const DAY = 86400000;
const days = Math.round((Date.parse(end) - Date.parse(start)) / DAY) + 1;
const shift = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

// Every path with its count in [from, to], both days included.
async function hits(from, to) {
  const out = new Map();
  let seen = [];
  for (;;) {
    const q = new URLSearchParams({ start: `${from}T00:00:00Z`, end: `${shift(to, 1)}T00:00:00Z`, limit: "100" });
    for (const id of seen) q.append("exclude_paths", String(id));
    const r = await fetch(`${site}/api/v0/stats/hits?${q}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`GoatCounter answered ${r.status}: ${await r.text()}`);
    const body = await r.json();
    for (const h of body.hits ?? []) out.set(h.path, (out.get(h.path) ?? 0) + (h.count ?? 0));
    if (!body.more) return out;
    seen = seen.concat((body.hits ?? []).map((h) => h.path_id));
  }
}

// A page counts in every version: /0.21.0/guide/agents is /guide/agents.
const page = (path) => path.replace(/^\/\d+\.\d+\.\d+\//, "/").replace(/\/$/, "") || "/";
const sum = (m, pred) => [...m].filter(([p]) => pred(p)).reduce((n, [, c]) => n + c, 0);

const ROWS = [
  ["home", (p) => page(p) === "/"],
  ["getting started", (p) => page(p) === "/guide/getting-started"],
  ["why lask", (p) => page(p) === "/guide/why-lask"],
  ["agents", (p) => page(p) === "/guide/agents"],
  ["security model", (p) => page(p) === "/guide/security"],
  ["example: agent bounds", (p) => page(p) === "/examples/agent-bounds"],
  ["click: get started", (p) => p === "click-get-started"],
  ["click: agents", (p) => p === "click-agents"],
  ["click: security", (p) => p === "click-security"],
  ["click: github", (p) => p === "click-github"],
];

const now = await hits(start, end);
const before = await hits(shift(start, -days), shift(start, -1));
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : "—");

console.log(`${start} to ${end} (${days} days), against the ${days} days before\n`);
console.log("".padEnd(24) + "before".padStart(8) + "now".padStart(8));
for (const [name, pred] of ROWS) {
  console.log(name.padEnd(24) + String(sum(before, pred)).padStart(8) + String(sum(now, pred)).padStart(8));
}
const funnel = (m) => pct(sum(m, ROWS[1][1]), sum(m, ROWS[0][1]));
const toGithub = (m) => pct(sum(m, ROWS[9][1]), sum(m, ROWS[0][1]));
console.log("\n" + "getting started / home".padEnd(24) + funnel(before).padStart(8) + funnel(now).padStart(8));
console.log("github clicks / home".padEnd(24) + toGithub(before).padStart(8) + toGithub(now).padStart(8));
