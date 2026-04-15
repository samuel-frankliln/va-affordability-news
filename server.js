require("dotenv").config();
const express = require("express");
const session = require("express-session");
const Anthropic = require("@anthropic-ai/sdk");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "data", "articles.json");

// ── Anthropic client ─────────────────────────────────────────────────────────
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-secret",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 8 }, // 8 hours
  })
);

// ── Article storage (flat JSON file — no database needed) ────────────────────
function loadArticles() {
  if (!fs.existsSync(DATA_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return [];
  }
}

function saveArticles(articles) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(articles, null, 2));
}

// ── Auth middleware ───────────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  if (req.session.authenticated) return next();
  res.status(401).json({ error: "Not authenticated" });
}

// ── Auth routes ───────────────────────────────────────────────────────────────
app.post("/api/login", (req, res) => {
  const { password } = req.body;
  if (password === process.env.EDITOR_PASSWORD) {
    req.session.authenticated = true;
    res.json({ ok: true });
  } else {
    res.status(401).json({ error: "Wrong password" });
  }
});

app.post("/api/logout", (req, res) => {
  req.session.destroy();
  res.json({ ok: true });
});

app.get("/api/me", (req, res) => {
  res.json({ authenticated: !!req.session.authenticated });
});

// ── Article routes ────────────────────────────────────────────────────────────

// Public: get published articles
app.get("/api/articles", (req, res) => {
  const articles = loadArticles().filter((a) => a.status === "published");
  res.json(articles.reverse());
});

// Editor: get all articles (drafts + published + rejected)
app.get("/api/articles/all", requireAuth, (req, res) => {
  res.json(loadArticles().reverse());
});

// Editor: update article body + approve/reject
app.patch("/api/articles/:id", requireAuth, (req, res) => {
  const articles = loadArticles();
  const idx = articles.findIndex((a) => a.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not found" });

  const { status, body, title } = req.body;
  if (status) articles[idx].status = status;
  if (body !== undefined) articles[idx].body = body;
  if (title !== undefined) articles[idx].title = title;
  articles[idx].updatedAt = new Date().toISOString();

  saveArticles(articles);
  res.json(articles[idx]);
});

// Editor: delete an article
app.delete("/api/articles/:id", requireAuth, (req, res) => {
  const articles = loadArticles().filter((a) => a.id !== req.params.id);
  saveArticles(articles);
  res.json({ ok: true });
});

// ── AI generation route ───────────────────────────────────────────────────────
app.post("/api/generate", requireAuth, async (req, res) => {
  const { topic = "Virginia housing affordability", focus = "housing costs" } = req.body;

  // Set up SSE so the frontend can stream progress updates
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  function send(event, data) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  try {
    send("status", { message: "Connecting to Claude with web search..." });

    const prompt = `You are a news editor for "Virginia Affordability Watch", a website covering housing costs and economic affordability in Virginia.

Search the web for the most recent, real news articles about: "${topic}" with a focus on "${focus}" in Virginia.

Prioritize results from reputable sources such as:
- Virginia Mercury (virginiamercury.com)
- Richmond Times-Dispatch
- Washington Post (Virginia coverage)
- Virginia Housing Development Authority (vhda.com)
- Virginia Department of Housing and Community Development
- Zillow, Redfin, Realtor.com research blogs
- U.S. Census Bureau, HUD, BLS

After searching, write a 200-250 word news article based ONLY on what you actually found. Include real statistics and facts from the sources. Write in inverted-pyramid journalistic style (most important info first).

Return ONLY valid JSON, no markdown fences, no extra text:
{
  "title": "Headline here",
  "body": "Full article text here",
  "sources": [
    { "name": "Source display name", "url": "https://actual-source-url.com" }
  ]
}`;

    send("status", { message: "Searching live news sources..." });

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 2000,
      tools: [{ type: "web_search_20250305", name: "web_search" }],
      messages: [{ role: "user", content: prompt }],
    });

    const toolUses = response.content.filter((b) => b.type === "tool_use");
    send("status", {
      message: `Searched ${toolUses.length} query(s), reading results...`,
    });

    const textBlocks = response.content.filter((b) => b.type === "text");
    let raw = textBlocks.map((b) => b.text).join("").trim();
    raw = raw.replace(/```json|```/g, "").trim();

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Could not parse JSON from model response");

    const parsed = JSON.parse(jsonMatch[0]);
    if (!parsed.title || !parsed.body) throw new Error("Missing title or body");

    const article = {
      id: Date.now().toString(),
      title: parsed.title,
      body: parsed.body,
      sources: parsed.sources || [],
      topic,
      focus,
      status: "draft",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const articles = loadArticles();
    articles.push(article);
    saveArticles(articles);

    send("status", { message: "Article drafted successfully!" });
    send("done", { article });
    res.end();
  } catch (err) {
    send("error", { message: err.message });
    res.end();
  }
});

// Serve editor dashboard at /editor
app.get("/editor", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "editor.html"));
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`Virginia Affordability Watch running at http://localhost:${PORT}`);
});
