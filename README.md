# TriageAI: AI Support-Ticket Triage

![CI](https://github.com/SANTHOSHINICHANDRASEKAR23/ticket-triage-agent/actions/workflows/ci.yml/badge.svg)

A full-stack web app that reads a customer support message and returns its **category**, **priority** and **sentiment**, plus a confidence estimate, a short explanation and a suggested reply for a human to review. Every analysis is saved and shown in a searchable history.

**Live demo:** https://ticket-triage-agent-beta.vercel.app

> This is a portfolio project. Please don't enter personal or confidential information in the demo, because submitted tickets are stored in a database.

## Features

- Classifies tickets into 5 categories, 4 priority levels and 3 sentiments using the Gemini API.
- Returns an AI confidence estimate (0 to 100), a one-sentence summary, a classification explanation and a suggested reply.
- Ticket history with pagination, category and priority filters, text search and sorting.
- Each visitor sees only their own tickets, using an anonymous `httpOnly` cookie. There are no accounts.
- Redis rate limits protect the AI quota, and they run before the AI call.
- Responsive React interface with loading and error states, priority and sentiment badges, a copy-reply button and ARIA labels.

## How it works

```mermaid
flowchart LR
  UI["React UI (Next.js)"] -->|POST /api/triage| API["Route handler"]
  API --> V["Validate input"]
  V --> RL["Redis rate limits"]
  RL --> AI["Gemini API (JSON schema)"]
  AI --> CHK["Re-validate AI output"]
  CHK --> DB[("PostgreSQL via Prisma")]
  UI -->|GET /api/tickets| LIST["Route handler"] --> DB
```

Design decisions:

- **Structured output, checked twice.** Gemini is asked for JSON that follows a response schema, and the server validates every field again before saving. A malformed AI answer returns `502` and is never stored.
- **Rate limit before the AI call.** Requests are counted in Upstash Redis with a sliding window, so a rejected request never uses AI quota. If Redis is unreachable, the API fails closed with `503` instead of spending quota unprotected.
- **Ticket text is untrusted input.** The prompt tells the model to ignore any instructions inside a ticket, and the model's output is validated like any other external data.
- **Visitor-scoped history.** Tickets are saved with an anonymous visitor ID and every history query filters by it.

## Tech stack

| Area | Tools |
| --- | --- |
| Framework | Next.js (App Router, route handlers), React, TypeScript |
| Styling | Tailwind CSS |
| AI | Google Gemini API (structured JSON output) |
| Database | PostgreSQL with Prisma ORM and migrations |
| Rate limiting | Upstash Redis (sliding window) |
| Testing | Vitest (69 tests, all external services mocked) |
| Quality | ESLint, GitHub Actions CI |
| Hosting | Vercel |

## API

### `POST /api/triage`

Request body:

```json
{ "ticket": "I was charged twice for the same order." }
```

`ticket` must be a non-empty string of at most 5,000 characters. A successful call returns `201` with:

```json
{
  "success": true,
  "ticketId": "…",
  "ticket": "…",
  "analysis": {
    "category": "Payment",
    "priority": "High",
    "sentiment": "Negative",
    "summary": "…",
    "suggestedResponse": "…",
    "confidenceScore": 90,
    "classificationReason": "…"
  },
  "createdAt": "…"
}
```

| Status | Meaning |
| --- | --- |
| 201 | Ticket classified and saved |
| 400 | Invalid JSON, or a missing, non-string, empty or too long `ticket` |
| 415 | `Content-Type` is not `application/json` |
| 429 | Rate limit exceeded; the `Retry-After` header gives the wait in seconds |
| 502 | The AI returned an invalid classification |
| 503 | The rate limiter is unavailable |
| 500 | Any other failure, including a Gemini or database error |

Allowed values: category is `Payment`, `Technical`, `Delivery`, `Account` or `Other`. Priority is `Low`, `Medium`, `High` or `Critical`. Sentiment is `Positive`, `Neutral` or `Negative`.

### `GET /api/tickets`

Returns the current visitor's tickets, newest first by default.

| Query parameter | Default | Notes |
| --- | --- | --- |
| `page` | 1 | Positive integer |
| `pageSize` | 10 | 1 to 100 |
| `category` | none | One of the category values above |
| `priority` | none | One of the priority values above |
| `search` | none | Up to 200 characters; matches ticket text and summary |
| `sort` | `newest` | `newest` or `oldest` |

The response includes `tickets` and a `pagination` object (`currentPage`, `pageSize`, `totalTickets`, `totalPages`, `hasNextPage`, `hasPreviousPage`).

### Rate limits

Each window is 10 minutes. A request is rejected when any of these limits is reached: 10 requests per visitor, 20 per IP address and 40 across the whole app.

## Run it locally

Requirements: Node.js 20 or newer, a PostgreSQL database, a free [Upstash](https://upstash.com) Redis database and a Gemini API key.

```bash
git clone https://github.com/SANTHOSHINICHANDRASEKAR23/ticket-triage-agent.git
cd ticket-triage-agent
npm install
```

Create two copies of `.env.example` with your own values. Prisma's CLI reads `.env`, and Next.js reads `.env.local`:

```bash
cp .env.example .env
cp .env.example .env.local
```

Then create the tables and start the app:

```bash
npx prisma migrate dev
npm run dev
```

Open http://localhost:3000.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Gemini API key |
| `GEMINI_MODEL` | No | Model name; defaults to `gemini-3.5-flash-lite` |
| `DATABASE_URL` | Yes | PostgreSQL connection string (also used for migrations) |
| `DATABASE_URL_POOLED` | No | Pooled connection string for serverless hosting; the app prefers it when set |
| `UPSTASH_REDIS_REST_URL` | Yes | Upstash Redis REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | Yes | Upstash Redis REST token |

Never commit `.env` or `.env.local`. They are listed in `.gitignore`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Generate the Prisma client and build for production |
| `npm run lint` | Run ESLint |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with a coverage report |

## Testing

The 69 tests cover input validation, AI-output checks, rate limiting, database and Redis failures, visitor scoping, filters and pagination. Gemini, Prisma and Redis are mocked, so the tests need no network, database or API keys. GitHub Actions runs lint, type-check, tests and a production build on every push and pull request.

## Known limitations

- **No accounts.** Visitor identity is a browser cookie. Clearing cookies or switching browser means the old history is no longer reachable, and anyone holding the cookie value is that visitor.
- **The AI confidence score is an estimate**, not a calibrated probability.
- **Classification accuracy has not been measured yet.** A labelled evaluation set is planned.
- **Tests are mocked.** They show that the code passes the visitor ID to every query, but they don't prove isolation against a real database.
- **Rate limits use IP addresses**, so people on the same network share the per-IP limit, and a client that rotates IP addresses can get around it.
- **No ticket deletion yet.** Stored tickets can only be removed from the database directly.
- **Free-tier services.** Gemini, Redis and database quotas can run out, and the app then returns errors.

## Roadmap

- Delete endpoint and a ticket status workflow
- Accuracy evaluation on a labelled ticket set
- Agent features: tool use for duplicate detection and ticket updates, with human approval
- A small MCP server that exposes ticket data to AI clients

## Author

Built by Santhoshini C. [LinkedIn](https://www.linkedin.com/in/santhoshini-c-a3414026a) · [GitHub](https://github.com/SANTHOSHINICHANDRASEKAR23)
