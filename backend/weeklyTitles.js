// ============================================================
// WEEKLY TITLES
// Pulls what already ranks from Search Console (via OpenSEO — free, no credits)
// and asks Claude for 8 data-backed blog titles for the week.
// Cached per week in memory + backend/data/weekly-titles.json.
// ============================================================

import keywordMap from "./keywordMap.js";
import products from "./productData.js";
import { gsc, fmtRow, weeklyCached, getBlogPages, slugOf, BLOG_FILTER } from "./searchConsole.js";
import { getCannibalization } from "./seoInsights.js";

const TITLES_PER_WEEK = 8;

async function fetchSearchData() {
  const [pages, queries, striking, allPages, { conflicts }] = await Promise.all([
    gsc({ dimensions: ["page"], rowLimit: 40, filters: [BLOG_FILTER] }),
    gsc({ dimensions: ["query"], rowLimit: 100 }),
    // "Striking distance": queries on page 1–2 with real demand — easiest wins
    gsc({ dimensions: ["query"], rowLimit: 50, minPosition: 5, maxPosition: 20, minImpressions: 50 }),
    // Every blog URL Google knows about — used to avoid duplicate topics
    getBlogPages(),
    // Queries already split across several of our posts — don't add another competitor
    getCannibalization()
  ]);
  const existingSlugs = [...new Set(allPages.map(r => slugOf(r.keys[0])))];
  const splitQueries = conflicts.map(c => `${c.query} (${c.pages.length} posts compete)`);
  return { pages, queries, striking, existingSlugs, splitQueries };
}

function buildPrompt({ pages, queries, striking, existingSlugs, splitQueries }) {
  return `You are the SEO strategist for Nubokind (nubokind.com), an Indian baby brand.
Your job: plan exactly ${TITLES_PER_WEEK} new blog posts for this week, based on real Google Search Console data.

=== TOP BLOG PAGES (last 28 days) ===
${pages.map(fmtRow).join("\n")}

=== TOP SEARCH QUERIES (last 28 days) ===
${queries.map(fmtRow).join("\n")}

=== STRIKING-DISTANCE QUERIES (avg position 5–20, 50+ impressions) ===
${striking.map(fmtRow).join("\n")}

=== EXISTING BLOG SLUGS (do NOT repeat these topics) ===
${existingSlugs.join("\n")}

=== QUERIES ALREADY SPLIT ACROSS SEVERAL OF OUR POSTS (do NOT target these as a primary keyword) ===
${splitQueries.join("\n") || "(none)"}

=== PRODUCTS (titles may lead naturally to these) ===
${products.map(p => `- ${p.name}: ${p.bestFor}`).join("\n")}

=== ALLOWED CATEGORIES (use the key exactly) ===
${Object.keys(keywordMap).join(", ")}
Guide: teething/teethers → all_teethers; tummy time, high contrast, visual/sensory development,
play mats, books, flashcards, newborn gifts → books_kit; general newborn toys or brand posts → all_products.
For sales posts about ONE specific product, use its product category instead:
${products.map(p => `product:${p.id} (${p.name})`).join(", ")}

=== ALLOWED BLOG TYPES ===
general (practical tips), scientific (developmental science), sales (soft product conversion)

HOW TO PLAN:
1. Identify which topic clusters and blog formats (how-to guides, age-by-age guides, comparisons,
   "is X safe", "best X in India" lists, myth vs science) earn the most clicks and impressions.
   Plan more of what is working.
2. Target the striking-distance and high-impression/low-CTR queries — new supporting posts on
   these push the whole cluster up. Ignore brand queries (nubokind, nubo …) and irrelevant/foreign queries.
3. Each title must target a DIFFERENT primary keyword and must not duplicate an existing slug
   or target a query that is already split across several of our posts.
4. Mix it up: mostly general/scientific, about 2 sales posts. Include at least one title that suits
   the newer products (Sensory Baby Play Mat, Chanting Baby Ganesha Toy) where it fits the data.
5. Titles: natural, specific, click-worthy, 50–65 characters, primary keyword near the front,
   Indian parent context where it helps. Spell the brand "Nubokind" (never with an umlaut).
6. Questions and "how to"/"what is" phrasing are great for AI answer engines — use them where natural.

OUTPUT: Return ONLY valid JSON, no markdown fences, no explanation:
{
  "insights": {
    "whatsWorking": ["3–4 short bullets on which blog types/topics are ranking and why"],
    "keywordsToPush": ["6–10 keywords from the data to use more often"]
  },
  "titles": [
    {
      "title": "…",
      "primaryKeyword": "…",
      "keywords": ["primary keyword", "3–5 supporting keywords from the data"],
      "category": "one allowed category key",
      "blogType": "general | scientific | sales",
      "reason": "one sentence citing the data behind this pick"
    }
  ]
}`;
}

function parseResponse(text) {
  const json = text.match(/\{[\s\S]*\}/);
  if (!json) throw new Error("Claude did not return JSON for weekly titles");
  const data = JSON.parse(json[0]);
  const validTypes = ["general", "scientific", "sales"];
  data.titles = (data.titles || []).map(t => ({
    ...t,
    category: keywordMap[t.category] || products.some(p => `product:${p.id}` === t.category) ? t.category : "all_products",
    blogType: validTypes.includes(t.blogType) ? t.blogType : "general",
    keywords: Array.isArray(t.keywords) ? t.keywords : []
  }));
  return data;
}

// callClaude is injected from server.js so all Claude calls share one client/config.
export function getWeeklyTitles(callClaude, { refresh = false } = {}) {
  return weeklyCached("weekly-titles", async () => {
    const { text } = await callClaude(buildPrompt(await fetchSearchData()));
    const data = parseResponse(text);
    console.log(`[WeeklyTitles] Generated ${data.titles.length} titles`);
    return data;
  }, { refresh });
}
