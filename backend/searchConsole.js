// ============================================================
// SEARCH CONSOLE DATA (via OpenSEO — read-only, uses no credits)
// Shared helpers: GSC queries, weekly file cache, blog page list,
// and fetching a live blog page's title/meta/content.
// ============================================================

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { callTool } from "./openseoClient.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const SITE_DOMAIN = "nubokind.com";
const GSC_MAX_ROWS = 1000;

export const BLOG_FILTER = { dimension: "page", operator: "contains", expression: "/blogs/" };

// ── OpenSEO project ──
let projectId = process.env.OPENSEO_PROJECT_ID || null;
async function getProjectId() {
  if (projectId) return projectId;
  const { projects = [] } = await callTool("list_projects", {});
  const match = projects.find(p => (p.domain || "").includes(SITE_DOMAIN)) || projects[0];
  if (!match) throw new Error("No OpenSEO project found");
  projectId = match.id;
  return projectId;
}

// ── Search Console queries ──
export async function gsc(args) {
  const result = await callTool("get_search_console_performance", {
    projectId: await getProjectId(),
    dateRange: "last_28_days",
    ...args
  });
  if (!result.ok) throw new Error(`Search Console: ${result.reason || "request failed"}`);
  return result.rows || [];
}

// Paginates past the 1000-row limit, up to maxRows
export async function gscAll(args, maxRows = 5000) {
  const rows = [];
  while (rows.length < maxRows) {
    const page = await gsc({ ...args, rowLimit: GSC_MAX_ROWS, startRow: rows.length });
    rows.push(...page);
    if (page.length < GSC_MAX_ROWS) break;
  }
  return rows;
}

export const fmtRow = r =>
  `${r.keys.join(" | ")} — ${r.clicks} clicks, ${r.impressions} impr, CTR ${(r.ctr * 100).toFixed(1)}%, pos ${r.position ?? "?"}`;

// ── Weekly cache (memory + backend/data/<name>.json) ──
// Monday of the current week (YYYY-MM-DD) — cached results refresh every Monday
export function currentWeekKey() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

const memoryCache = {};
const inFlight = {};

function readCacheFile(name) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${name}.json`), "utf8")); } catch { return null; }
}

function writeCacheFile(name, data) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(path.join(DATA_DIR, `${name}.json`), JSON.stringify(data, null, 2));
  } catch (err) {
    console.warn(`[Cache] Could not write ${name}:`, err.message);
  }
}

export async function weeklyCached(name, build, { refresh = false } = {}) {
  const week = currentWeekKey();
  const cached = memoryCache[name] ?? (memoryCache[name] = readCacheFile(name));
  if (!refresh && cached?.week === week) return cached;
  if (inFlight[name]) return inFlight[name];

  inFlight[name] = (async () => {
    const data = { week, generatedAt: new Date().toISOString(), ...(await build()) };
    memoryCache[name] = data;
    writeCacheFile(name, data);
    return data;
  })();

  try { return await inFlight[name]; } finally { delete inFlight[name]; }
}

// ── Blog page list (every blog URL with GSC data, last 3 months) ──
let blogPagesCache = { at: 0, rows: [] };
const DAY_MS = 24 * 60 * 60 * 1000;

export async function getBlogPages() {
  if (Date.now() - blogPagesCache.at < DAY_MS && blogPagesCache.rows.length) return blogPagesCache.rows;
  const rows = await gsc({ dimensions: ["page"], dateRange: "last_3_months", rowLimit: GSC_MAX_ROWS, filters: [BLOG_FILTER] });
  blogPagesCache = { at: Date.now(), rows };
  return rows;
}

export const slugOf = url => url.split("?")[0].replace(/\/$/, "").split("/").pop();

export const titleFromSlug = url =>
  slugOf(url).replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());

// ── Live page fetch ──
const decode = s => s
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));

// Returns { title, metaDescription, h1, text } — text keeps headings as "## …" lines
export async function fetchPage(url, { maxChars = 14000 } = {}) {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; NubokindContentBot/1.0)" } });
  if (!res.ok) throw new Error(`Could not fetch ${url} (${res.status})`);
  const html = await res.text();

  const title = decode(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1].trim() || "");
  const metaDescription = decode(html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1] || "");

  // Article body: from the post's <h1> to the prev/next posts section (Shopify theme layout)
  const start = html.search(/<h1[\s>]/i);
  const endIdx = html.indexOf("prev-next-blog-posts", start);
  const body = html.slice(Math.max(start, 0), endIdx > start ? endIdx : undefined);
  const h1 = decode(body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1].replace(/<[^>]+>/g, "").trim() || "");

  const text = decode(body
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, "")
    .replace(/<h([1-4])[^>]*>/gi, (_, n) => `\n${"#".repeat(Number(n))} `)
    .replace(/<\/(p|li|h[1-6]|tr|div)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, maxChars);

  return { title, metaDescription, h1, text };
}
