// ============================================================
// SEO INSIGHTS — improving what's already published
//   1. CTR fixes        — new meta titles/descriptions for pages that rank but don't get clicked
//   2. Refresh blogs    — update packs for posts sitting just off the top spots (pos 5–20)
//   3. Internal links   — related existing blogs to link from new posts
//   4. Cannibalization  — queries split across several of our own blog pages
// All Search Console data comes via OpenSEO (no credits). Claude writes the copy.
// ============================================================

import { gsc, gscAll, fmtRow, weeklyCached, getBlogPages, fetchPage, slugOf, titleFromSlug, BLOG_FILTER } from "./searchConsole.js";
import products from "./productData.js";

const BRAND_QUERY = /n[uü]bo/i;

function parseJson(text, label) {
  const json = text.match(/\{[\s\S]*\}/);
  if (!json) throw new Error(`Claude did not return JSON for ${label}`);
  return JSON.parse(json[0]);
}

// ─────────────────────────────────────────────
// 1. CTR FIXES
// ─────────────────────────────────────────────
// Rough organic CTR benchmarks by average position — conservative on purpose
function expectedCtr(position) {
  const curve = [0.28, 0.15, 0.10, 0.07, 0.05, 0.04, 0.03, 0.025, 0.02, 0.018];
  if (position <= 10) return curve[Math.max(0, Math.round(position) - 1)];
  return position <= 20 ? 0.01 : 0.003;
}

const CTR_FIX_COUNT = 8;

export function getCtrFixes(callClaude, { refresh = false } = {}) {
  return weeklyCached("ctr-fixes", async () => {
    const pages = await gsc({ dimensions: ["page"], rowLimit: 200, filters: [BLOG_FILTER] });

    // Rank by clicks missed vs. what the position should earn
    const candidates = pages
      .map(r => ({ url: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position,
        missedClicks: Math.round(r.impressions * (expectedCtr(r.position) - r.ctr)) }))
      .filter(p => p.impressions >= 1000 && p.ctr < expectedCtr(p.position) * 0.6)
      .sort((a, b) => b.missedClicks - a.missedClicks)
      .slice(0, CTR_FIX_COUNT);

    if (!candidates.length) return { fixes: [] };

    const details = await Promise.all(candidates.map(async p => {
      const [queries, page] = await Promise.all([
        gsc({ dimensions: ["query"], rowLimit: 10, filters: [{ dimension: "page", operator: "equals", expression: p.url }] }),
        fetchPage(p.url, { maxChars: 600 }).catch(() => ({ title: "", metaDescription: "", h1: "" }))
      ]);
      return { ...p, queries, ...page };
    }));

    const prompt = `You are an SEO copywriter for Nubokind (nubokind.com), an Indian baby brand.
These blog posts rank on Google but get far fewer clicks than their position should earn.
Rewrite each page's meta title and meta description so more searchers click.

${details.map((d, i) => `### PAGE ${i + 1}
URL: ${d.url}
Current meta title: ${d.title || "(unknown)"}
Current meta description: ${d.metaDescription || "(unknown)"}
H1: ${d.h1 || "(unknown)"}
Stats (28 days): ${d.impressions} impressions, ${d.clicks} clicks, CTR ${(d.ctr * 100).toFixed(2)}%, avg position ${d.position}
Top search queries for this page:
${d.queries.map(fmtRow).join("\n")}`).join("\n\n")}

RULES:
- Match the wording people actually search (the top queries) — lead with the highest-impression query.
- Meta title: 50–60 characters, primary query near the front, end with "| Nubokind" only if it fits.
- Meta description: 140–155 characters, answer-first, specific (ages, numbers, safety), soft call to action.
- Fix outdated years (it is ${new Date().getFullYear()} now) and remove anything that over-promises.
- Spell the brand "Nubokind" — never use an umlaut (ü).
- Don't make medical claims.

OUTPUT: Return ONLY valid JSON, no markdown fences:
{ "fixes": [ { "url": "…", "newMetaTitle": "…", "newMetaDescription": "…", "why": "one sentence: what was wrong and what the new copy targets" } ] }`;

    const { text } = await callClaude(prompt);
    const rewrites = parseJson(text, "CTR fixes").fixes || [];

    return {
      fixes: details.map(d => {
        const r = rewrites.find(x => x.url === d.url) || {};
        return {
          url: d.url,
          impressions: d.impressions,
          clicks: d.clicks,
          ctr: d.ctr,
          position: d.position,
          missedClicks: d.missedClicks,
          topQueries: d.queries.slice(0, 5).map(q => q.keys[0]),
          currentMetaTitle: d.title,
          currentMetaDescription: d.metaDescription,
          newMetaTitle: r.newMetaTitle || "",
          newMetaDescription: r.newMetaDescription || "",
          why: r.why || ""
        };
      })
    };
  }, { refresh });
}

// ─────────────────────────────────────────────
// 2. REFRESH CANDIDATES + REFRESH PACK
// ─────────────────────────────────────────────
export async function getRefreshCandidates() {
  const pages = await gsc({ dimensions: ["page"], rowLimit: 300, filters: [BLOG_FILTER] });
  return {
    candidates: pages
      .filter(r => r.position >= 5 && r.position <= 20 && r.impressions >= 300)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 15)
      .map(r => ({ url: r.keys[0], title: titleFromSlug(r.keys[0]), clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }))
  };
}

export async function buildRefreshPack(callClaude, url) {
  const [queries, page, related] = await Promise.all([
    gsc({ dimensions: ["query"], dateRange: "last_3_months", rowLimit: 60, filters: [{ dimension: "page", operator: "equals", expression: url }] }),
    fetchPage(url),
    getRelatedBlogs(titleFromSlug(url), [], { exclude: url, limit: 5 })
  ]);

  const prompt = `You are refreshing an existing blog post for Nubokind (nubokind.com), an Indian baby brand.
The post ranks on Google page 1–2 but not in the top spots. Your job: tell the editor exactly what to ADD or FIX
so the post fully answers what searchers want. Do not rewrite the whole post.

URL: ${url}
Current meta title: ${page.title}
Current meta description: ${page.metaDescription}

=== SEARCH QUERIES THIS PAGE APPEARS FOR (last 3 months) ===
${queries.map(fmtRow).join("\n")}

=== CURRENT POST CONTENT (headings marked with #) ===
${page.text}

=== PRODUCTS (link only where genuinely relevant) ===
${products.map(p => `- ${p.name} (${p.price}): ${p.url} — best for ${p.bestFor}`).join("\n")}

=== RELATED NUBOKIND BLOGS (for internal links) ===
${related.map(r => `- ${r.title}: ${r.url}`).join("\n") || "(none)"}

INSTRUCTIONS:
1. Compare the queries against the content. List queries with real impressions that the post does not answer well.
2. Write 1–3 NEW sections that cover those gaps. Each: an H2 phrased like the search query, then 2–3 short
   paragraphs and/or a list. Start each section with a direct 1–2 sentence answer (great for AI answer engines).
3. Write 2–4 NEW FAQ entries for question-style queries not already in the post's FAQ.
4. List at most 6 concrete fixes, most impactful first: outdated years (it is ${new Date().getFullYear()}), thin sections,
   missing internal links, unclear answers. Each fix is one short sentence.
5. Suggest an improved meta title (50–60 chars) and meta description (140–155 chars) based on the top queries.
- Spell the brand "Nubokind" — never with an umlaut.
- SAFETY: Never invent medical or developmental specifics (exact distances, durations, ages, risks) that are not
  already in the post or widely established guidance — phrase guidance softly ("many experts suggest",
  "research indicates"). No fear-based language ("not optional", "missed window"). Warm, reassuring tone.
- HTML for sections: only <h2>, <h3>, <p>, <ul>, <li>, <strong>, <a href>. No styles, no classes.

OUTPUT FORMAT — follow exactly, no markdown fences, nothing else.
First a JSON object (plain text values only — NO HTML inside the JSON):
{
  "summary": "2 sentences: why this post is stuck and what the refresh targets",
  "missingQueries": ["…"],
  "newFaqs": [ { "question": "…", "answer": "plain text answer" } ],
  "fixes": ["…"],
  "metaTitle": "…",
  "metaDescription": "…"
}
Then each new section as its own block:
<<<SECTION after="existing heading to insert after">
<h2>…</h2><p>…</p>
SECTION>>>`;

  // HTML lives outside the JSON (quotes in href="" break JSON), so parse the two parts separately.
  // One retry covers the occasional malformed response.
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { text } = await callClaude(prompt);
    try {
      const jsonPart = text.split("<<<SECTION")[0];
      const data = parseJson(jsonPart, "refresh pack");
      data.newSections = [...text.matchAll(/<<<SECTION after="([^"]*)">\s*([\s\S]*?)\s*SECTION>>>/g)]
        .map(m => ({ placeAfter: m[1], html: m[2] }));
      return { url, currentMetaTitle: page.title, currentMetaDescription: page.metaDescription, ...data };
    } catch (err) {
      lastError = err;
      console.warn(`[Refresh] Parse failed (attempt ${attempt + 1}):`, err.message);
    }
  }
  throw lastError;
}

// ─────────────────────────────────────────────
// 3. INTERNAL LINKS
// ─────────────────────────────────────────────
const STOPWORDS = new Set("a an and are at be best by can do does for from how i in is it its my of on or the to vs what when which why with your you baby babies india guide month months old".split(" "));

const tokens = str => (str || "").toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOPWORDS.has(w));

// Related existing blogs, scored by word overlap with the topic + keywords, boosted by clicks
export async function getRelatedBlogs(topic, keywords = [], { exclude = null, limit = 6 } = {}) {
  const want = new Set([...tokens(topic), ...keywords.slice(0, 8).flatMap(tokens)]);
  if (!want.size) return [];
  const pages = await getBlogPages();
  return pages
    .filter(r => r.keys[0] !== exclude)
    .map(r => {
      const overlap = tokens(slugOf(r.keys[0])).filter(w => want.has(w)).length;
      return { url: r.keys[0], title: titleFromSlug(r.keys[0]), clicks: r.clicks, overlap, score: overlap + Math.log10(r.clicks + 1) * 0.5 };
    })
    .filter(r => r.overlap >= 2 || (r.overlap === 1 && r.clicks >= 20))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// ─────────────────────────────────────────────
// 4. CANNIBALIZATION
// ─────────────────────────────────────────────
export function getCannibalization({ refresh = false } = {}) {
  return weeklyCached("cannibalization", async () => {
    const rows = await gscAll({ dimensions: ["query", "page"], dateRange: "last_3_months", filters: [BLOG_FILTER] }, 5000);

    const byQuery = new Map();
    for (const r of rows) {
      const [query, url] = r.keys;
      // Only pages genuinely in the running (top 30) count as competing
      if (BRAND_QUERY.test(query) || r.impressions < 10 || r.position > 30) continue;
      if (!byQuery.has(query)) byQuery.set(query, []);
      byQuery.get(query).push({ url, title: titleFromSlug(url), clicks: r.clicks, impressions: r.impressions, position: r.position });
    }

    const conflicts = [...byQuery.entries()]
      .filter(([, pages]) => pages.length >= 2)
      .map(([query, pages]) => {
        // Primary = the page Google rewards most (clicks, then best position)
        pages.sort((a, b) => b.clicks - a.clicks || a.position - b.position);
        return { query, totalImpressions: pages.reduce((s, p) => s + p.impressions, 0), primary: pages[0].url, pages };
      })
      .filter(c => c.totalImpressions >= 100)
      .sort((a, b) => b.totalImpressions - a.totalImpressions)
      .slice(0, 25);

    return { conflicts };
  }, { refresh });
}
