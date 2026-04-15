# Virginia Affordability Watch

An AI-powered news pipeline that searches live news sources for Virginia housing affordability coverage, routes drafts through a human editorial review, and publishes approved articles to a clean public website.
<img width="1489" height="1251" alt="image" src="https://github.com/user-attachments/assets/9d3ec08a-6d78-492a-a627-6a4ceeb17f1a" />


## How it works

```
AI Agent (Claude + web search)
    → drafts article from real sources
        → Editor Dashboard (password-protected)
            → human reviews, edits, approves or rejects
                → Public Website
```

## Features

- **Live web search** — Claude searches Virginia Mercury, Richmond Times-Dispatch, VHDA, Census Bureau, Zillow Research, and more
- **Editor dashboard** — review queue, inline editing, approve / reject / unpublish
- **Public website** — clean, readable news site with source links on every article
- **No database required** — articles stored in a local JSON file
- **Fully self-hosted** — runs on any Node.js server or platform (Railway, Render, Fly.io, etc.)

## Quick start

### 1. Clone and install

```bash
git clone https://github.com/YOUR_USERNAME/va-affordability-news.git
cd va-affordability-news
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env`:

```
ANTHROPIC_API_KEY=sk-ant-your-key-here
SESSION_SECRET=any-long-random-string-here
EDITOR_PASSWORD=your-chosen-password
PORT=3000
```

Get your Anthropic API key at [console.anthropic.com](https://console.anthropic.com).

### 3. Run

```bash
npm start
```

Visit:
- **Public site** → http://localhost:3000
- **Editor dashboard** → http://localhost:3000/editor

## Deploying to the web

### Railway (easiest)

1. Push to GitHub
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
3. Add your environment variables in the Railway dashboard
4. Done — Railway gives you a public URL automatically

### Render

1. Push to GitHub
2. Go to [render.com](https://render.com) → New Web Service → connect your repo
3. Build command: `npm install`
4. Start command: `npm start`
5. Add environment variables in the Render dashboard

### Fly.io

```bash
fly launch
fly secrets set ANTHROPIC_API_KEY=sk-ant-... SESSION_SECRET=... EDITOR_PASSWORD=...
fly deploy
```

## Project structure

```
va-affordability-news/
├── server.js          # Express server + API routes + AI generation
├── public/
│   ├── index.html     # Public news site
│   ├── article.html   # Single article page
│   └── editor.html    # Editor dashboard (password-protected)
├── data/
│   └── articles.json  # Article storage (auto-created, git-ignored)
├── .env.example       # Environment variable template
└── package.json
```

## API routes

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/articles` | Public | Get published articles |
| GET | `/api/articles/all` | Editor | Get all articles |
| POST | `/api/generate` | Editor | Generate a new draft via Claude |
| PATCH | `/api/articles/:id` | Editor | Update status / body / title |
| DELETE | `/api/articles/:id` | Editor | Delete an article |
| POST | `/api/login` | — | Log in to editor |
| POST | `/api/logout` | — | Log out |

## Customization

**Change news sources**: Edit the `prompt` in the `POST /api/generate` handler in `server.js` — just update the list of sources you want Claude to prioritize.

**Change topics / focus areas**: Edit the focus area buttons in `public/editor.html`.

**Style the public site**: All CSS is in `public/index.html` — it's plain CSS with CSS variables, easy to adjust.

**Scheduled generation**: Add a cron job (or use a service like EasyCron) to hit `POST /api/generate` on a schedule with a saved API key.

## Cost

Each article generation uses Claude Sonnet with web search — roughly **$0.01–0.05 per article** depending on how much the model searches. For a low-volume site generating a few articles per day, monthly costs are typically under $5.

## License

MIT
