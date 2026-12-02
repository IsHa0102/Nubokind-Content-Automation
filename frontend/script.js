// ============================================================
// Nubokind Content Generator — frontend/script.js
// ============================================================

const BASE_URL = window.location.origin;
const API = BASE_URL;

// ─────────────────────────────────────────────
// Safe fetch — always reads text first, then parses JSON
// Prevents "Unexpected token '<'" when server returns HTML
// ─────────────────────────────────────────────
async function safeFetch(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  try {
    const data = JSON.parse(text);
    if (!res.ok) throw new Error(data.detail || data.error || `HTTP ${res.status}`);
    return data;
  } catch (parseErr) {
    // Server returned non-JSON (HTML error page, etc.)
    throw new Error(`Server error (${res.status}): ${text.substring(0, 120)}`);
  }
}

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
function getInputs() {
  return {
    topic: document.getElementById("topic").value.trim(),
    description: document.getElementById("description").value.trim(),
    category: document.getElementById("category").value,
    blogType: document.getElementById("blogType").value,
    mediumType: document.getElementById("mediumType").value,
    // Keywords from a weekly title — only while its title is still in the topic box
    keywords: selectedTitle && document.getElementById("topic").value.trim() === selectedTitle.title
      ? selectedTitle.keywords
      : []
  };
}

function setLoading(active, message = "Generating content, please wait…") {
  const btns = ["btnBlog", "btnArticle", "btnBoth"];
  const indicator = document.getElementById("loadingIndicator");
  document.getElementById("loadingText").textContent = message;
  btns.forEach(id => document.getElementById(id).disabled = active);
  indicator.classList.toggle("active", active);
}

function setOutput(field, text) {
  document.getElementById(field).value = text || "";
}

// ─────────────────────────────────────────────
// Copy to clipboard
// ─────────────────────────────────────────────
async function copyOutput(outputId, btnId) {
  const text = document.getElementById(outputId).value;
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    const btn = document.getElementById(btnId);
    btn.textContent = "Copied!";
    btn.classList.add("copied");
    setTimeout(() => {
      btn.textContent = outputId === "blogOutput" ? "Copy Blog" : "Copy Article";
      btn.classList.remove("copied");
    }, 2000);
  } catch (err) {
    alert("Could not copy — please select and copy manually.");
  }
}

// ─────────────────────────────────────────────
// Generate Blog only → POST /generate-blog
// ─────────────────────────────────────────────
async function generateBlog() {
  const { topic, description, category, blogType, keywords } = getInputs();
  if (!topic) { alert("Please enter a topic."); return; }

  setLoading(true, "Generating Shopify blog…");
  setOutput("blogOutput", "");
  clearSeoPanel();

  try {
    const data = await safeFetch(`${API}/generate-blog`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, description, category, blogType, keywords })
    });
    // Response shape: { title, metaTitle, metaDescription, excerpt, content }
    setOutput("blogOutput", data.content || data.blog || "");
    renderSeoPanel(data);
    if (data.warning) alert(data.warning);
    await refreshHistory();
  } catch (err) {
    console.error(err);
    setOutput("blogOutput", "Error: " + err.message);
  } finally {
    setLoading(false);
  }
}

// ─────────────────────────────────────────────
// Generate Article only → POST /generate-article
// ─────────────────────────────────────────────
async function generateArticle() {
  const { topic, description, category, mediumType, keywords } = getInputs();
  if (!topic) { alert("Please enter a topic."); return; }

  setLoading(true, "Generating Medium article…");
  setOutput("mediumOutput", "");

  try {
    const data = await safeFetch(`${API}/generate-article`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, description, category, mediumType, keywords })
    });
    setOutput("mediumOutput", data.article);
    await refreshHistory();
  } catch (err) {
    console.error(err);
    setOutput("mediumOutput", "Error: " + err.message);
  } finally {
    setLoading(false);
  }
}

// ─────────────────────────────────────────────
// Generate Both → POST /generate
// ─────────────────────────────────────────────
async function generateBoth() {
  const { topic, description, category, blogType, mediumType, keywords } = getInputs();
  if (!topic) { alert("Please enter a topic."); return; }

  setLoading(true, "Generating blog + article (this takes ~30s)…");
  setOutput("blogOutput", "");
  setOutput("mediumOutput", "");
  clearSeoPanel();

  try {
    const data = await safeFetch(`${API}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, description, category, blogType, mediumType, keywords })
    });
    setOutput("blogOutput", data.blog);
    setOutput("mediumOutput", data.medium);
    renderSeoPanel(data);
    if (data.warning) alert(data.warning);
    await refreshHistory();
  } catch (err) {
    console.error(err);
    setOutput("blogOutput", "Error: " + err.message);
  } finally {
    setLoading(false);
  }
}

// ─────────────────────────────────────────────
// History
// ─────────────────────────────────────────────
let historyOpen = false;

function toggleHistory() {
  historyOpen = !historyOpen;
  document.getElementById("historyList").classList.toggle("open", historyOpen);
  document.getElementById("historyChevron").textContent = historyOpen ? "▲" : "▼";
  if (historyOpen) refreshHistory();
}

async function refreshHistory() {
  try {
    const res = await fetch(`${API}/history`);
    const items = await res.json();
    renderHistory(items);
  } catch (err) {
    console.error("Could not load history:", err);
  }
}

function renderHistory(items) {
  const list = document.getElementById("historyList");
  const empty = document.getElementById("historyEmpty");

  // Remove old items (keep empty message)
  list.querySelectorAll(".history-item").forEach(el => el.remove());

  if (!items || items.length === 0) {
    empty.style.display = "block";
    return;
  }
  empty.style.display = "none";

  items.forEach(item => {
    const el = document.createElement("div");
    el.className = "history-item";

    const date = new Date(item.timestamp).toLocaleString("en-IN", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });

    const badges = [];
    if (item.hasBlog) badges.push(`<span class="badge badge-blog">${item.blogType || "blog"}</span>`);
    if (item.hasArticle) badges.push(`<span class="badge badge-article">${item.mediumType || "article"}</span>`);
    if (item.description) badges.push(`<span class="badge badge-desc">has description</span>`);

    el.innerHTML = `
      <div class="h-topic">${escapeHtml(item.topic)}</div>
      <div class="h-meta">${date} · ${escapeHtml(categoryLabel(item.category))}</div>
      <div class="h-badges">${badges.join("")}</div>
    `;

    // Click to load full content
    el.addEventListener("click", () => loadHistoryItem(item.id));
    list.appendChild(el);
  });
}

async function loadHistoryItem(id) {
  try {
    const res = await fetch(`${API}/history/${id}`);
    const item = await res.json();
    if (item.blog) {
      setOutput("blogOutput", item.blog);
      // Restore SEO fields if they were saved with this history entry
      renderSeoPanel({
        metaTitle: item.metaTitle || "",
        metaDescription: item.metaDescription || "",
        excerpt: item.excerpt || ""
      });
    }
    if (item.article) setOutput("mediumOutput", item.article);
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    console.error("Could not load history item:", err);
  }
}

function escapeHtml(str) {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ─────────────────────────────────────────────
// SEO Panel helpers
// ─────────────────────────────────────────────

// Clears the SEO panel back to its empty/hidden state
function clearSeoPanel() {
  document.getElementById("seoPanelBlog").classList.remove("visible");
  setSeoField("metaTitleValue", "", "metaTitleCount", 70);
  setSeoField("metaDescValue", "", "metaDescCount", 160);
  setSeoField("excerptValue", "");
}

// Populates the SEO panel with data from the API response
function renderSeoPanel(data) {
  const { metaTitle = "", metaDescription = "", excerpt = "" } = data;

  // Show the panel if we have at least one field
  const hasContent = metaTitle || metaDescription || excerpt;
  if (!hasContent) return;
  document.getElementById("seoPanelBlog").classList.add("visible");

  setSeoField("metaTitleValue", metaTitle, "metaTitleCount", 70);
  setSeoField("metaDescValue", metaDescription, "metaDescCount", 160);
  setSeoField("excerptValue", excerpt);
}

// Sets a seo-value div's text, toggles 'empty' style, and optionally updates char counter
function setSeoField(valueId, text, countId, limit) {
  const el = document.getElementById(valueId);
  if (!el) return;
  if (text) {
    el.textContent = text;
    el.classList.remove("empty");
  } else {
    el.textContent = "\u2014"; // em-dash placeholder
    el.classList.add("empty");
  }
  if (countId && limit) {
    const countEl = document.getElementById(countId);
    if (!countEl) return;
    const len = (text || "").length;
    countEl.textContent = `${len} / ${limit}`;
    countEl.className = "seo-char-count" + (len === 0 ? "" : len <= limit ? " ok" : " warn");
  }
}

// Copy a seo-value div's text content to clipboard
async function copySeoField(valueId, btnId) {
  const text = document.getElementById(valueId)?.textContent?.trim();
  if (!text || text === "\u2014") return;
  try {
    await navigator.clipboard.writeText(text);
    const btn = document.getElementById(btnId);
    const orig = btn.textContent;
    btn.textContent = "Copied!";
    btn.classList.add("copied");
    setTimeout(() => { btn.textContent = orig; btn.classList.remove("copied"); }, 2000);
  } catch {
    alert("Could not copy — please select and copy manually.");
  }
}

// ─────────────────────────────────────────────
// Weekly Titles → GET /weekly-titles
// ─────────────────────────────────────────────
let weeklyTitles = [];
let selectedTitle = null;

async function loadWeeklyTitles(refresh = false) {
  const list = document.getElementById("weeklyList");
  const btn = document.getElementById("btnRefreshTitles");
  list.innerHTML = `<div class="weekly-status">${refresh ? "Analysing Search Console data and planning new titles (~20s)…" : "Loading this week's titles…"}</div>`;
  btn.disabled = true;

  try {
    const data = await safeFetch(`${API}/weekly-titles${refresh ? "?refresh=1" : ""}`);
    weeklyTitles = data.titles || [];
    document.getElementById("weeklyWeek").textContent = data.week ? `· week of ${data.week}` : "";
    renderWeeklyInsights(data.insights);
    renderWeeklyTitles();
  } catch (err) {
    console.error(err);
    list.innerHTML = `<div class="weekly-status" style="color:#cc6655;">Could not load titles: ${escapeHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
}

function renderWeeklyInsights(insights) {
  const el = document.getElementById("weeklyInsights");
  if (!insights) { el.innerHTML = ""; return; }
  const working = (insights.whatsWorking || []).map(i => `<li>${escapeHtml(i)}</li>`).join("");
  const kws = (insights.keywordsToPush || []).map(escapeHtml).join(" · ");
  el.innerHTML = `<div class="weekly-insights">
    <strong>What's ranking</strong><ul>${working}</ul>
    <strong>Keywords to push:</strong> ${kws}
  </div>`;
}

function renderWeeklyTitles() {
  const list = document.getElementById("weeklyList");
  if (!weeklyTitles.length) {
    list.innerHTML = `<div class="weekly-status">No titles this week — try Refresh.</div>`;
    return;
  }
  list.innerHTML = weeklyTitles.map((t, i) => `
    <div class="title-item${selectedTitle === t ? " selected" : ""}">
      <div class="title-body">
        <div class="title-text">${escapeHtml(t.title)}</div>
        <div class="title-meta">
          <span class="badge badge-blog">${escapeHtml(t.blogType)}</span>
          <span class="badge badge-article">${escapeHtml(categoryLabel(t.category))}</span>
        </div>
        <div class="title-keywords">🔑 ${(t.keywords || []).map(escapeHtml).join(", ")}</div>
        <div class="title-reason">${escapeHtml(t.reason)}</div>
      </div>
      <button class="btn btn-use" onclick="useWeeklyTitle(${i})">Use</button>
    </div>`).join("");
}

// Fills the form with a weekly title — its keywords are sent with the next generation
function useWeeklyTitle(index) {
  const t = weeklyTitles[index];
  if (!t) return;
  // Clear a description that came from a previously used product idea
  const desc = document.getElementById("description");
  if (selectedTitle?.description && desc.value === selectedTitle.description) desc.value = "";
  selectedTitle = t;
  document.getElementById("topic").value = t.title;
  document.getElementById("category").value = t.category;
  document.getElementById("blogType").value = t.blogType;
  renderWeeklyTitles();
  if (productTopics.length) renderProductTopics();
  document.getElementById("topic").scrollIntoView({ behavior: "smooth", block: "center" });
}

// ─────────────────────────────────────────────
// Product Blog Ideas → GET /product-topics
// ─────────────────────────────────────────────
let productTopics = [];

async function loadProductTopics(refresh = false) {
  const list = document.getElementById("productTopicsList");
  const btn = document.getElementById("btnRefreshProductTopics");
  list.innerHTML = `<div class="weekly-status">${refresh ? "Reading search data and planning topics for every product (~1 min)…" : "Loading product blog ideas…"}</div>`;
  btn.disabled = true;

  try {
    const data = await safeFetch(`${API}/product-topics${refresh ? "?refresh=1" : ""}`);
    productTopics = data.products || [];
    const filter = document.getElementById("productTopicsFilter");
    const current = filter.value;
    filter.innerHTML = `<option value="">All products</option>` + productTopics
      .map(p => `<option value="${escapeHtml(p.productId)}">${escapeHtml(p.name)}</option>`).join("");
    filter.value = current;
    renderProductTopics();
  } catch (err) {
    console.error(err);
    list.innerHTML = `<div class="weekly-status" style="color:#cc6655;">Could not load product ideas: ${escapeHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
}

function renderProductTopics() {
  const list = document.getElementById("productTopicsList");
  const filter = document.getElementById("productTopicsFilter").value;
  const groups = productTopics.filter(p => !filter || p.productId === filter);
  if (!groups.some(p => p.topics.length)) {
    list.innerHTML = `<div class="weekly-status">No product ideas yet — try Refresh.</div>`;
    return;
  }
  list.innerHTML = groups.map(p => `
    <div class="product-group-name">${escapeHtml(p.name)}</div>
    ${p.topics.map((t, i) => `
      <div class="title-item${selectedTitle === t ? " selected" : ""}">
        <div class="title-body">
          <div class="title-text">${escapeHtml(t.title)}</div>
          <div class="title-meta">
            <span class="badge badge-blog">${escapeHtml(t.blogType)}</span>
          </div>
          <div class="title-desc">${escapeHtml(t.description)}</div>
          <div class="title-keywords">🔑 ${(t.keywords || []).map(escapeHtml).join(", ")}</div>
          <div class="title-reason">${escapeHtml(t.reason)}</div>
        </div>
        <button class="btn btn-use" onclick="useProductTopic('${escapeHtml(p.productId)}', ${i})">Use</button>
      </div>`).join("")}`).join("");
}

// Fills the form with a product topic — description, product category and keywords included
function useProductTopic(productId, index) {
  const t = productTopics.find(p => p.productId === productId)?.topics[index];
  if (!t) return;
  selectedTitle = t;
  document.getElementById("topic").value = t.title;
  document.getElementById("description").value = t.description;
  document.getElementById("category").value = t.category;
  document.getElementById("blogType").value = t.blogType;
  renderProductTopics();
  renderWeeklyTitles();
  document.getElementById("topic").scrollIntoView({ behavior: "smooth", block: "center" });
}

// ─────────────────────────────────────────────
// Improve Existing Blogs → /seo/* (Search Console via OpenSEO)
// ─────────────────────────────────────────────
const seoState = { tab: null, loaded: {}, ctrFixes: [], candidates: [], packs: {}, conflicts: [] };

const pct = n => `${(n * 100).toFixed(2)}%`;
const shortUrl = url => url.replace(/^https:\/\/nubokind\.com\/blogs\/[^/]+\//, "");

function showSeoTab(tab, refresh = false) {
  seoState.tab = tab;
  document.querySelectorAll(".seo-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  document.getElementById("btnSeoRefresh").style.display = tab === "candidates" ? "none" : "";
  if (!seoState.loaded[tab] || refresh) loadSeoTab(tab, refresh);
  else renderSeoTab();
}

async function loadSeoTab(tab, refresh) {
  const body = document.getElementById("seoTabBody");
  const slow = tab === "ctr" ? " Claude is rewriting meta titles (~30s)…" : "";
  body.innerHTML = `<div class="weekly-status">Loading Search Console data…${slow}</div>`;
  try {
    if (tab === "ctr") {
      seoState.ctrFixes = (await safeFetch(`${API}/seo/ctr-fixes${refresh ? "?refresh=1" : ""}`)).fixes || [];
    } else if (tab === "candidates") {
      seoState.candidates = (await safeFetch(`${API}/seo/refresh-candidates`)).candidates || [];
    } else {
      seoState.conflicts = (await safeFetch(`${API}/seo/cannibalization${refresh ? "?refresh=1" : ""}`)).conflicts || [];
    }
    seoState.loaded[tab] = true;
    if (seoState.tab === tab) renderSeoTab();
  } catch (err) {
    console.error(err);
    if (seoState.tab === tab) body.innerHTML = `<div class="weekly-status" style="color:#cc6655;">Error: ${escapeHtml(err.message)}</div>`;
  }
}

function renderSeoTab() {
  const body = document.getElementById("seoTabBody");
  const renderers = { ctr: renderCtrFixes, candidates: renderCandidates, conflicts: renderConflicts };
  body.innerHTML = renderers[seoState.tab]();
}

// 1. Meta title fixes
function renderCtrFixes() {
  if (!seoState.ctrFixes.length) return `<div class="weekly-status">No pages with a click-through problem this week.</div>`;
  return `<p class="seo-hint">These posts rank but few searchers click. Paste the new title/description into Shopify → Blog post → Search engine listing.</p>` +
    seoState.ctrFixes.map((f, i) => `
    <div class="title-item">
      <div class="title-body">
        <div class="title-text"><a href="${escapeHtml(f.url)}" target="_blank">${escapeHtml(shortUrl(f.url))}</a></div>
        <div class="title-meta">
          <span class="badge badge-blog">${f.impressions.toLocaleString()} impr</span>
          <span class="badge badge-desc">CTR ${pct(f.ctr)}</span>
          <span class="badge badge-article">pos ${f.position}</span>
          <span class="badge badge-desc">~${f.missedClicks} missed clicks</span>
        </div>
        <div class="fix-row"><span class="fix-label">Old title</span><span class="fix-old">${escapeHtml(f.currentMetaTitle || "—")}</span></div>
        <div class="fix-row"><span class="fix-label">New title</span><span class="fix-new">${escapeHtml(f.newMetaTitle)}</span>
          <button class="btn-copy-seo" onclick="copyText(seoState.ctrFixes[${i}].newMetaTitle, this)">Copy</button></div>
        <div class="fix-row"><span class="fix-label">Old desc</span><span class="fix-old">${escapeHtml(f.currentMetaDescription || "—")}</span></div>
        <div class="fix-row"><span class="fix-label">New desc</span><span class="fix-new">${escapeHtml(f.newMetaDescription)}</span>
          <button class="btn-copy-seo" onclick="copyText(seoState.ctrFixes[${i}].newMetaDescription, this)">Copy</button></div>
        <div class="title-keywords">🔍 ${f.topQueries.map(escapeHtml).join(", ")}</div>
        <div class="title-reason">${escapeHtml(f.why)}</div>
      </div>
    </div>`).join("");
}

// 2. Refresh candidates + packs
function renderCandidates() {
  if (!seoState.candidates.length) return `<div class="weekly-status">No posts in positions 5–20 with enough impressions.</div>`;
  return `<p class="seo-hint">Posts on Google page 1–2 but not in the top spots. "Build refresh" finds the searches each post misses and writes sections + FAQs to add.</p>` +
    seoState.candidates.map((c, i) => `
    <div class="title-item" style="flex-direction:column;">
      <div style="display:flex;gap:12px;width:100%;align-items:flex-start;">
        <div class="title-body">
          <div class="title-text"><a href="${escapeHtml(c.url)}" target="_blank">${escapeHtml(c.title)}</a></div>
          <div class="title-meta">
            <span class="badge badge-article">pos ${c.position}</span>
            <span class="badge badge-blog">${c.impressions.toLocaleString()} impr</span>
            <span class="badge badge-desc">${c.clicks} clicks · CTR ${pct(c.ctr)}</span>
          </div>
        </div>
        <button class="btn btn-use" id="btnPack${i}" onclick="buildRefreshPack(${i})">${seoState.packs[c.url] ? "Rebuild" : "Build refresh"}</button>
      </div>
      <div id="pack${i}" style="width:100%;">${seoState.packs[c.url] ? renderPack(seoState.packs[c.url], i) : ""}</div>
    </div>`).join("");
}

async function buildRefreshPack(i) {
  const c = seoState.candidates[i];
  const btn = document.getElementById(`btnPack${i}`);
  const box = document.getElementById(`pack${i}`);
  btn.disabled = true;
  box.innerHTML = `<div class="weekly-status">Reading the post and its search queries (~40s)…</div>`;
  try {
    const pack = await safeFetch(`${API}/seo/refresh-blog`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: c.url })
    });
    seoState.packs[c.url] = pack;
    box.innerHTML = renderPack(pack, i);
    btn.textContent = "Rebuild";
  } catch (err) {
    console.error(err);
    box.innerHTML = `<div class="weekly-status" style="color:#cc6655;">Error: ${escapeHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
}

function packHtml(pack) {
  const sections = (pack.newSections || []).map(s => `<!-- Insert after: ${s.placeAfter} -->\n${s.html}`).join("\n\n");
  const faqs = (pack.newFaqs || []).map(f => `<h3>${f.question}</h3>\n<p>${f.answer}</p>`).join("\n");
  return [sections, faqs ? `<!-- Add to the FAQ section -->\n${faqs}` : ""].filter(Boolean).join("\n\n");
}

function renderPack(pack, i) {
  const list = items => (items || []).map(x => `<li>${escapeHtml(x)}</li>`).join("");
  return `<div class="pack">
    <p>${escapeHtml(pack.summary)}</p>
    <strong>Searches the post doesn't answer yet</strong><ul>${list(pack.missingQueries)}</ul>
    <strong>Where the new sections go</strong><ul>${list((pack.newSections || []).map(s => `After "${s.placeAfter}"`))}</ul>
    <div class="fix-row"><strong>New sections + FAQs (HTML)</strong>
      <button class="btn-copy-seo" onclick="copyText(packHtml(seoState.packs[seoState.candidates[${i}].url]), this)">Copy HTML</button></div>
    <textarea class="output-box pack-html" readonly>${escapeHtml(packHtml(pack))}</textarea>
    <strong>Other fixes</strong><ul>${list(pack.fixes)}</ul>
    <div class="fix-row"><span class="fix-label">Meta title</span><span class="fix-new">${escapeHtml(pack.metaTitle)}</span>
      <button class="btn-copy-seo" onclick="copyText(seoState.packs[seoState.candidates[${i}].url].metaTitle, this)">Copy</button></div>
    <div class="fix-row"><span class="fix-label">Meta desc</span><span class="fix-new">${escapeHtml(pack.metaDescription)}</span>
      <button class="btn-copy-seo" onclick="copyText(seoState.packs[seoState.candidates[${i}].url].metaDescription, this)">Copy</button></div>
  </div>`;
}

// 4. Competing pages (cannibalization)
function renderConflicts() {
  if (!seoState.conflicts.length) return `<div class="weekly-status">No searches are split across several of your posts.</div>`;
  return `<p class="seo-hint">Several of your posts rank for the same search, so Google splits the traffic. Keep the ★ post as the main one: link the others to it with this search as anchor text, or merge them into it and 301-redirect.</p>` +
    seoState.conflicts.map(c => `
    <div class="title-item">
      <div class="title-body">
        <div class="title-text">"${escapeHtml(c.query)}"</div>
        <div class="title-meta"><span class="badge badge-blog">${c.totalImpressions.toLocaleString()} impr</span>
          <span class="badge badge-desc">${c.pages.length} posts compete</span></div>
        ${c.pages.map(p => `<div class="conflict-page">${p.url === c.primary ? "★" : "·"}
          <a href="${escapeHtml(p.url)}" target="_blank">${escapeHtml(p.title)}</a>
          <span>pos ${p.position} · ${p.clicks} clicks · ${p.impressions} impr</span></div>`).join("")}
      </div>
    </div>`).join("");
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text || "");
    const orig = btn.textContent;
    btn.textContent = "Copied!";
    setTimeout(() => { btn.textContent = orig; }, 1500);
  } catch {
    alert("Could not copy — please select and copy manually.");
  }
}

// ─────────────────────────────────────────────
// Product categories → GET /products
// Adds one Category option per product, for product-specific blogs
// ─────────────────────────────────────────────
async function loadProductCategories() {
  try {
    const items = await safeFetch(`${API}/products`);
    document.getElementById("productCategories").innerHTML = items
      .map(p => `<option value="${escapeHtml(p.category)}">${escapeHtml(p.name)}</option>`)
      .join("");
  } catch (err) {
    console.error("Could not load product categories:", err);
  }
}

// Human-readable name for a category value (e.g. "product:chanting-ganesha" → "Chanting Baby Ganesha Toy")
function categoryLabel(value) {
  const option = [...document.getElementById("category").options].find(o => o.value === value);
  return option ? option.textContent : value || "";
}

// ─────────────────────────────────────────────
// Init
// ─────────────────────────────────────────────
// Pre-load history silently on page load
window.addEventListener("DOMContentLoaded", async () => {
  // Product options first — weekly titles and history show product category names
  await loadProductCategories();
  refreshHistory();
  loadWeeklyTitles();
  loadProductTopics();
});