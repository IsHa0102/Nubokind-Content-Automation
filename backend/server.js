import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import { fileURLToPath } from "url";
import keywordMap from "./keywordMap.js";
import products from "./productData.js";
import { getWeeklyTitles } from "./weeklyTitles.js";
import { getProductTopics } from "./productTopics.js";
import { getCtrFixes, getRefreshCandidates, buildRefreshPack, getRelatedBlogs, getCannibalization } from "./seoInsights.js";

import {
  blogGeneralPrompt,
  blogScientificPrompt,
  blogSalesPrompt,
  mediumStoryPrompt,
  mediumSciencePrompt,
  mediumSoftSalesPrompt
} from "./promptTemplates.js";

dotenv.config();

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Middleware — order matters: cors + json BEFORE static
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../frontend")));

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

// ===== IN-MEMORY HISTORY =====
const history = [];

// ===== HELPER: Select blog prompt =====
function selectBlogPrompt(topic, keywords, blogType, description, links = [], focusProduct = null) {
  if (blogType === "general") {
    return blogGeneralPrompt(topic, keywords, description, links, focusProduct);
  } else if (blogType === "scientific") {
    return blogScientificPrompt(topic, keywords, description, links, focusProduct);
  } else {
    return blogSalesPrompt(topic, keywords, focusProduct?.url || "https://nubokind.com", description, links, focusProduct);
  }
}

// ===== HELPER: Internal links for a new blog =====
// Related existing blogs from Search Console. Never blocks generation if OpenSEO is down.
async function findInternalLinks(topic, keywords) {
  if (!process.env.OPENSEO_API_KEY) return [];
  try {
    return await getRelatedBlogs(topic, keywords);
  } catch (err) {
    console.warn("Internal links unavailable:", err.message);
    return [];
  }
}

// ===== HELPER: Select medium prompt =====
function selectMediumPrompt(topic, keywords, mediumType, description, focusProduct = null) {
  // Medium prompts have no product block — pass the focus product as editor context
  if (focusProduct) {
    description = [description, `Product to feature: ${focusProduct.name} (${focusProduct.url}) — best for ${focusProduct.bestFor}.`]
      .filter(Boolean).join("\n");
  }
  if (mediumType === "story") {
    return mediumStoryPrompt(topic, description);
  } else if (mediumType === "science") {
    return mediumSciencePrompt(topic, keywords, description);
  } else {
    return mediumSoftSalesPrompt(topic, description);
  }
}

// ===== HELPER: Product categories =====
// Category values like "product:sensory-play-mat" make a blog about one product.
const PRODUCT_CATEGORY_PREFIX = "product:";

function focusProductFor(category) {
  if (!category?.startsWith(PRODUCT_CATEGORY_PREFIX)) return null;
  return products.find(p => p.id === category.slice(PRODUCT_CATEGORY_PREFIX.length)) || null;
}

// ===== HELPER: Resolve keywords =====
// Keywords picked for a weekly title (from Search Console data) go first,
// followed by the category's (or focus product's) standard keyword list.
function resolveKeywords(category, extraKeywords) {
  const extra = Array.isArray(extraKeywords) ? extraKeywords.filter(k => typeof k === "string" && k.trim()) : [];
  const base = focusProductFor(category)?.keywords || keywordMap[category] || [];
  return [...new Set([...extra, ...base])];
}

// ===== HELPER: Call Claude =====
// Returns { text, truncated }. truncated=true means Claude hit the max_tokens
// ceiling before finishing — the HTML and/or the trailing METADATA block may be cut off.
async function callClaude(prompt) {
  // Cache-busting note to avoid stale responses
  const fullPrompt = prompt + "\n\n<!-- System Note: Generate full length, format v2.1 -->";
  const response = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 16000,
    messages: [{ role: "user", content: fullPrompt }]
  });
  const truncated = response.stop_reason === "max_tokens";
  if (truncated) {
    console.warn("Response was truncated — hit max_tokens before finishing.");
  }
  return { text: stripBrandUmlaut(response.content[0].text), truncated };
}

// ===== HELPER: Normalize brand spelling =====
// Parents search "nubo", not "nübo" — replace the umlaut (precomposed or combining) in the brand name.
function stripBrandUmlaut(text) {
  return text.replace(/n(ü|ü)bo/gi, (m, u) =>
    m.replace(u, /[ÜU]/.test(u) ? "U" : "u")
  );
}

// ===== HELPER: Clean blog HTML =====
// Post-processes Claude's blog output to fix CSS bleedthrough into Shopify theme.
// Runs every time regardless of what Claude generated — reliable, not prompt-dependent.
function cleanBlogHtml(html) {
  // 1. Remove border-bottom from h1 rules → prevents the thick line under the title
  html = html.replace(/(h1[^{]*\{[^}]*)border-bottom\s*:[^;]+;?\s*/g, "$1");
  html = html.replace(/(h1[^{]*\{[^}]*)padding-bottom\s*:[^;]+;?\s*/g, "$1");

  // 2. Scope bare `a { }` selectors to `article a { }` → prevents navbar underlines.
  // Only matches when `a` is the only/leading selector on the line (not `.card a {`).
  html = html.replace(/^(\s*)a(\s*\{)/gm, "$1article a$2");

  return html;
}

// ===== HELPER: Parse metadata block from Claude's blog output =====
// Claude appends a <!--METADATA_START--> ... <!--METADATA_END--> block after the HTML.
// This function extracts it, returning { htmlContent, title, metaTitle, metaDescription, excerpt }.
function parseBlogOutput(rawText) {
  // Split on the metadata delimiter
  const metaStartTag = "<!--METADATA_START-->";
  const metaEndTag = "<!--METADATA_END-->";

  const metaStart = rawText.indexOf(metaStartTag);
  const metaEnd = rawText.indexOf(metaEndTag);

  let htmlContent = rawText;
  let metaTitle = "";
  let metaDescription = "";
  let excerpt = "";

  if (metaStart !== -1 && metaEnd !== -1) {
    // Everything before the metadata block is the HTML content
    htmlContent = rawText.slice(0, metaStart).trim();

    const metaBlock = rawText.slice(metaStart + metaStartTag.length, metaEnd).trim();

    // Parse each field from the metadata block
    const extractField = (fieldName) => {
      const regex = new RegExp(`^${fieldName}:\\s*(.+)$`, "m");
      const match = metaBlock.match(regex);
      return match ? match[1].trim() : "";
    };

    metaTitle = extractField("META_TITLE");
    metaDescription = extractField("META_DESCRIPTION");
    excerpt = extractField("EXCERPT");
  } else {
    // Fallback: Claude didn't emit the block — log a warning, continue gracefully
    console.warn("METADATA block not found in Claude output. Fields will be empty.");
  }

  // Extract the page <title> from the HTML for the top-level `title` field
  const titleMatch = htmlContent.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : "";

  // Enforce character limits (trim silently if Claude over-ran)
  if (metaTitle.length > 70) metaTitle = metaTitle.slice(0, 70).trimEnd();
  if (metaDescription.length > 160) metaDescription = metaDescription.slice(0, 160).trimEnd();

  return { htmlContent, title, metaTitle, metaDescription, excerpt };
}

// ===== GET /history =====
app.get("/history", (req, res) => {
  // Return history newest-first, without full content (just metadata) for list
  const summary = history.map(item => ({
    id: item.id,
    timestamp: item.timestamp,
    topic: item.topic,
    category: item.category,
    blogType: item.blogType,
    mediumType: item.mediumType,
    description: item.description,
    hasBlog: !!item.blog,
    hasArticle: !!item.article
  }));
  res.json(summary.slice().reverse());
});

// ===== GET /history/:id =====
app.get("/history/:id", (req, res) => {
  const item = history.find(h => h.id === parseInt(req.params.id));
  if (!item) return res.status(404).json({ error: "Not found" });
  res.json(item);
});

// ===== GET /products =====
// Product list for the Category dropdown (product-specific blogs)
app.get("/products", (req, res) => {
  res.json(products.map(p => ({ id: p.id, name: p.name, category: PRODUCT_CATEGORY_PREFIX + p.id })));
});

// ===== GET /weekly-titles =====
// 8 data-backed blog titles for the week (Search Console via OpenSEO → Claude).
// Cached for the week; ?refresh=1 forces a fresh plan.
app.get("/weekly-titles", async (req, res) => {
  try {
    if (!process.env.OPENSEO_API_KEY) {
      return res.status(500).json({ error: "OPENSEO_API_KEY not configured" });
    }
    const data = await getWeeklyTitles(callClaude, { refresh: req.query.refresh === "1" });
    res.json(data);
  } catch (error) {
    console.error("ERROR /weekly-titles:", error);
    res.status(500).json({ error: "Could not build this week's titles", detail: error.message });
  }
});

// ===== GET /product-topics =====
// 3 SEO/GEO blog ideas per product, each with a short description (cached weekly; ?refresh=1 rebuilds)
app.get("/product-topics", async (req, res) => {
  try {
    if (!process.env.OPENSEO_API_KEY) {
      return res.status(500).json({ error: "OPENSEO_API_KEY not configured" });
    }
    const data = await getProductTopics(callClaude, { refresh: req.query.refresh === "1" });
    res.json(data);
  } catch (error) {
    console.error("ERROR /product-topics:", error);
    res.status(500).json({ error: "Could not build product blog ideas", detail: error.message });
  }
});

// ===== SEO: improve existing blogs (Search Console via OpenSEO) =====
function requireOpenSeo(res) {
  if (process.env.OPENSEO_API_KEY) return true;
  res.status(500).json({ error: "OPENSEO_API_KEY not configured" });
  return false;
}

// Meta title/description rewrites for pages that rank but don't get clicked (cached weekly)
app.get("/seo/ctr-fixes", async (req, res) => {
  if (!requireOpenSeo(res)) return;
  try {
    res.json(await getCtrFixes(callClaude, { refresh: req.query.refresh === "1" }));
  } catch (error) {
    console.error("ERROR /seo/ctr-fixes:", error);
    res.status(500).json({ error: "Could not build meta title fixes", detail: error.message });
  }
});

// Blog posts ranking in positions 5–20 — best candidates for a refresh
app.get("/seo/refresh-candidates", async (req, res) => {
  if (!requireOpenSeo(res)) return;
  try {
    res.json(await getRefreshCandidates());
  } catch (error) {
    console.error("ERROR /seo/refresh-candidates:", error);
    res.status(500).json({ error: "Could not load refresh candidates", detail: error.message });
  }
});

// Update pack (new sections, FAQs, fixes, meta) for one existing post
app.post("/seo/refresh-blog", async (req, res) => {
  if (!requireOpenSeo(res)) return;
  const { url } = req.body;
  if (!url || !/^https:\/\/nubokind\.com\/blogs\//.test(url)) {
    return res.status(400).json({ error: "A nubokind.com blog URL is required" });
  }
  try {
    res.json(await buildRefreshPack(callClaude, url));
  } catch (error) {
    console.error("ERROR /seo/refresh-blog:", error);
    res.status(500).json({ error: "Could not build the refresh pack", detail: error.message });
  }
});

// Queries where several of our own blog posts compete (cached weekly)
app.get("/seo/cannibalization", async (req, res) => {
  if (!requireOpenSeo(res)) return;
  try {
    res.json(await getCannibalization({ refresh: req.query.refresh === "1" }));
  } catch (error) {
    console.error("ERROR /seo/cannibalization:", error);
    res.status(500).json({ error: "Could not load competing pages", detail: error.message });
  }
});

// ===== POST /generate-blog =====
// Response shape:
// { title, metaTitle, metaDescription, excerpt, content }
app.post("/generate-blog", async (req, res) => {
  try {
    const { topic, category, blogType, description } = req.body;
    const keywords = resolveKeywords(category, req.body.keywords);

    const internalLinks = await findInternalLinks(topic, keywords);
    const blogPrompt = selectBlogPrompt(topic, keywords, blogType || "general", description, internalLinks, focusProductFor(category));

    const { text: rawBlogText, truncated } = await callClaude(blogPrompt);

    // Parse structured fields out of Claude's response
    const { htmlContent, title, metaTitle, metaDescription, excerpt } =
      parseBlogOutput(rawBlogText);

    // Clean the HTML portion for Shopify compatibility
    const content = cleanBlogHtml(htmlContent);

    console.log("BLOG generated for:", topic, "| metaTitle:", metaTitle || "(empty)");

    // Save to history (store enriched fields for future retrieval)
    history.push({
      id: Date.now(),
      timestamp: new Date().toISOString(),
      topic,
      category,
      blogType: blogType || "general",
      mediumType: null,
      description: description || "",
      blog: content,
      article: null,
      // New enriched fields
      title,
      metaTitle,
      metaDescription,
      excerpt
    });

    res.json({
      title,
      metaTitle,
      metaDescription,
      excerpt,
      content,
      internalLinks,
      warning: truncated
        ? "The response was cut off before Claude finished — the blog and/or its meta title/description/excerpt may be incomplete. Try again or use a narrower topic."
        : undefined
    });
  } catch (error) {
    console.error("ERROR /generate-blog:", error);
    res.status(500).json({ error: "Something went wrong generating the blog" });
  }
});

// ===== POST /generate-article =====
app.post("/generate-article", async (req, res) => {
  try {
    const { topic, category, mediumType, description } = req.body;
    const keywords = resolveKeywords(category, req.body.keywords);

    const mediumPrompt = selectMediumPrompt(topic, keywords, mediumType || "story", description, focusProductFor(category));
    const { text: articleText } = await callClaude(mediumPrompt);

    console.log("ARTICLE generated for:", topic);

    // Save to history
    history.push({
      id: Date.now(),
      timestamp: new Date().toISOString(),
      topic,
      category,
      blogType: null,
      mediumType: mediumType || "story",
      description: description || "",
      blog: null,
      article: articleText
    });

    res.json({ article: articleText });
  } catch (error) {
    console.error("ERROR /generate-article:", error);
    res.status(500).json({ error: "Something went wrong generating the article" });
  }
});

// ===== POST /generate (legacy — generates both) =====
app.post("/generate", async (req, res) => {
  try {
    const { topic, category, blogType, mediumType, description } = req.body;
    const keywords = resolveKeywords(category, req.body.keywords);

    const internalLinks = await findInternalLinks(topic, keywords);
    const blogPrompt = selectBlogPrompt(topic, keywords, blogType || "general", description, internalLinks, focusProductFor(category));
    const mediumPrompt = selectMediumPrompt(topic, keywords, mediumType || "story", description, focusProductFor(category));

    const [blogResult, articleResult] = await Promise.all([
      callClaude(blogPrompt),
      callClaude(mediumPrompt)
    ]);
    const { text: rawBlogText, truncated } = blogResult;
    const { text: articleText } = articleResult;

    const { htmlContent, title, metaTitle, metaDescription, excerpt } =
      parseBlogOutput(rawBlogText);
    const blogText = cleanBlogHtml(htmlContent);

    console.log("BLOG+ARTICLE generated for:", topic, "| metaTitle:", metaTitle || "(empty)");

    // Save to history
    history.push({
      id: Date.now(),
      timestamp: new Date().toISOString(),
      topic,
      category,
      blogType: blogType || "general",
      mediumType: mediumType || "story",
      description: description || "",
      blog: blogText,
      article: articleText,
      title,
      metaTitle,
      metaDescription,
      excerpt
    });

    res.json({
      blog: blogText,
      medium: articleText,
      title,
      metaTitle,
      metaDescription,
      excerpt,
      warning: truncated
        ? "The response was cut off before Claude finished — the blog and/or its meta title/description/excerpt may be incomplete. Try again or use a narrower topic."
        : undefined
    });
  } catch (error) {
    console.error("ERROR /generate:", error);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// ===== GLOBAL ERROR HANDLER (always returns JSON, never HTML) =====
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: err.message || "Internal server error" });
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, "../frontend/index.html"));
});

// ===== START SERVER =====
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});