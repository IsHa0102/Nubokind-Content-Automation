// ============================================================
// PRODUCT BLOG IDEAS
// For each product: 3 new SEO/GEO-friendly blog topics with a short
// description, based on the Search Console queries that relate to it.
// Cached per week in memory + backend/data/product-topics.json.
// ============================================================

import products from "./productData.js";
import { gscAll, fmtRow, weeklyCached, getBlogPages, slugOf } from "./searchConsole.js";
import { getCannibalization } from "./seoInsights.js";

const TOPICS_PER_PRODUCT = 3;
const QUERIES_PER_PRODUCT = 25;

// Words too generic to tie a search query to one product
const GENERIC = new Set([
  "baby", "babies", "for", "toy", "toys", "india", "newborn", "newborns", "best", "the", "and",
  "of", "kids", "infant", "infants", "gift", "gifts", "set", "kit", "month", "months", "old", "to", "in", "a"
]);

const BRAND = /n[uü]bo/i;

function matchTerms(product) {
  const words = product.keywords.join(" ").toLowerCase().split(/[^a-z]+/);
  return [...new Set(words.filter(w => w.length > 2 && !GENERIC.has(w)))];
}

// Search queries (last 3 months) that mention one of the product's distinctive terms
function queriesFor(product, rows) {
  const terms = matchTerms(product);
  return rows
    .filter(r => {
      const q = r.keys[0].toLowerCase();
      return !BRAND.test(q) && terms.some(t => q.split(/\s+/).includes(t));
    })
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, QUERIES_PER_PRODUCT);
}

async function fetchSearchData() {
  const [queryRows, allPages, { conflicts }] = await Promise.all([
    gscAll({ dimensions: ["query"], dateRange: "last_3_months" }, 3000),
    getBlogPages(),
    getCannibalization()
  ]);
  return {
    perProduct: products.map(p => ({ product: p, queries: queriesFor(p, queryRows) })),
    existingSlugs: [...new Set(allPages.map(r => slugOf(r.keys[0])))],
    splitQueries: conflicts.map(c => c.query)
  };
}

function buildPrompt({ perProduct, existingSlugs, splitQueries }) {
  const productBlocks = perProduct.map(({ product: p, queries }) => `### ${p.id} — ${p.name} (${p.price})
Best for: ${p.bestFor}
Product keywords: ${p.keywords.join(", ")}
Related Search Console queries (last 3 months):
${queries.length ? queries.map(fmtRow).join("\n") : "(no matching queries yet — use the product keywords and what Indian parents search for)"}`).join("\n\n");

  return `You are the SEO and GEO (AI answer engine) strategist for Nubokind (nubokind.com), an Indian baby brand.
Plan exactly ${TOPICS_PER_PRODUCT} new blog topics for EACH product below. Each blog will feature that one product.

=== PRODUCTS AND THEIR SEARCH DATA ===
${productBlocks}

=== EXISTING BLOG SLUGS (do NOT repeat these topics) ===
${existingSlugs.join("\n")}

=== QUERIES ALREADY SPLIT ACROSS SEVERAL OF OUR POSTS (do NOT target these as a primary keyword) ===
${splitQueries.join("\n") || "(none)"}

HOW TO PLAN:
1. Start from the parent's problem or question, not the product. The product is the answer the blog leads to.
   Good angles: "how to / when to / is it safe" questions, age-by-age guides, "best X for Y in India",
   buying guides with a checklist, comparisons ("X vs Y"), routines, and gift guides.
2. SEO: each topic targets ONE primary keyword with real demand (prefer queries from the data with high
   impressions, or positions 5–20). Primary keyword near the front of the title. Titles 50–65 characters.
   Every topic across ALL products must target a DIFFERENT primary keyword.
3. GEO: titles and descriptions should suit AI answer engines (ChatGPT, Gemini, Google AI Overviews) —
   question-style or clearly answerable titles, a direct answer in the first paragraph, an FAQ section,
   specific facts and numbers that are safe to state, and Indian parent context where it helps.
4. Per product, mix blog types: at least one "sales" (soft product conversion) and at least one
   "general" (practical tips) or "scientific" (developmental science).
5. SAFETY: never invent product specs, materials, certifications (BIS, FDA, etc.), study results,
   statistics or medical claims. Refer to each product only by its name and its "Best for" uses —
   never describe its design, shape, textures, sounds, materials or what is inside it.
   Prices in rupees (₹), never $. In "reason", quote numbers exactly as they appear in the data.
   Spell the brand "Nubokind" / "Nubo", never with an umlaut.
6. No two topics (across all products) may share a title angle — there must be only ONE newborn/Indian
   gift guide in the whole plan, and only one "best teether for X month" title per age.

For each topic write a "description" for the writer: at most 3 short sentences (max 60 words) covering
the angle, the key questions the blog should answer (they become the FAQ), and how the product fits in.
Keep "reason" to one short sentence.

OUTPUT: Return ONLY valid JSON, no markdown fences, no explanation:
{
  "products": [
    {
      "productId": "product id exactly as given",
      "topics": [
        {
          "title": "…",
          "primaryKeyword": "…",
          "keywords": ["primary keyword", "3–5 supporting keywords"],
          "blogType": "general | scientific | sales",
          "description": "2–3 sentences",
          "reason": "one sentence citing the data or search intent behind this pick"
        }
      ]
    }
  ]
}`;
}

function parseResponse(text) {
  const json = text.match(/\{[\s\S]*\}/);
  if (!json) throw new Error("Claude did not return JSON for product topics");
  const data = JSON.parse(json[0]);
  const validTypes = ["general", "scientific", "sales"];
  const byId = Object.fromEntries((data.products || []).map(p => [p.productId, p.topics || []]));

  // Keep product order and names from productData.js; drop anything Claude made up
  return {
    products: products.map(p => ({
      productId: p.id,
      name: p.name,
      topics: (byId[p.id] || []).map(t => ({
        title: t.title,
        primaryKeyword: t.primaryKeyword,
        keywords: Array.isArray(t.keywords) ? t.keywords : [],
        blogType: validTypes.includes(t.blogType) ? t.blogType : "sales",
        category: `product:${p.id}`,
        description: t.description || "",
        reason: t.reason || ""
      }))
    }))
  };
}

// callClaude is injected from server.js so all Claude calls share one client/config.
export function getProductTopics(callClaude, { refresh = false } = {}) {
  return weeklyCached("product-topics", async () => {
    const { text } = await callClaude(buildPrompt(await fetchSearchData()));
    const data = parseResponse(text);
    const count = data.products.reduce((n, p) => n + p.topics.length, 0);
    console.log(`[ProductTopics] Generated ${count} topics for ${data.products.length} products`);
    return data;
  }, { refresh });
}
