# CommerceCare

CommerceCare is a local-first full-stack e-commerce customer-support platform featuring customer ticket management, order inspection, a backend-orchestrated Google Gemini AI support agent (`@google/genai`), deterministic local return-policy retrieval (RAG), idempotent simulated refunds with a ₹5,000 human-review threshold, and a staff review console.

> **Demo Notice:** All orders, return policy rules, and refund executions in CommerceCare are local demonstration records and simulated operations. No real payment processor or merchant platform is connected.

---

## Table of Contents

- [Architecture & Key Highlights](#architecture--key-highlights)
- [Architecture & Human-Review Flow Diagrams](#architecture--human-review-flow-diagrams)
- [Prerequisites](#prerequisites)
- [Setup Steps](#setup-steps)
- [Environment Variables](#environment-variables)
- [Database Setup, Migrations & Seed Data](#database-setup-migrations--seed-data)
- [Database Schema & ER Diagram](#database-schema--er-diagram)
- [Run Commands & Service URLs](#run-commands--service-urls)
- [Automated Tests & Quality Checks](#automated-tests--quality-checks)
- [API Documentation](#api-documentation)
- [Project Structure & Additional Docs](#project-structure--additional-docs)

---

## Architecture & Key Highlights

- **Frontend (`apps/web`)**: React 19 + Vite in plain JavaScript & JSX (`React Router`, `lucide-react`). Styled with a minimalist **Swiss** design system (`#FFFFFF` & `#F7F7F8` surfaces, `Inter` / neo-grotesque typography, deliberate Yves Klein Blue `#002FA7` accent, 1 px hairline index grids, tabular composition numerals, and an architectural **Case Timeline Rail** across customer and staff views).
- **Backend (`apps/api`)**: Node.js 22+ & Express in ES modules featuring Zod request validation, `bcryptjs` password hashing, short-lived JWT access tokens + rotating `HttpOnly` refresh cookies (`cc_refresh_token`), `helmet`, `express-rate-limit`, `pino` redacted structured logs, and OpenAPI/Swagger UI.
- **Database (`apps/api/prisma`)**: PostgreSQL 16 with Prisma ORM, committed SQL migrations (`apps/api/prisma/migrations/20260101000000_init`), row-level locking (`SELECT ... FOR UPDATE`) for concurrent refund balance safety, and an idempotent seed script (`apps/api/prisma/seed.js`).
- **AI Agent & RAG (`apps/api/src/ai/` & `apps/api/src/rag/`)**:
  - `AI_PROVIDER=gemini` runs Google's official `@google/genai` SDK strictly on the backend (`GEMINI_API_KEY` is never exposed to the browser).
  - `AI_PROVIDER=mock` provides a deterministic local adapter implementing the same contract for offline tests and demos. Never silently falls back from `gemini` to `mock` on API errors.
  - Hardcoded backend tool allowlist (`get_order_details`, `search_return_policy`, `process_refund`, `escalate_to_human`) with Zod argument validation, bounded tool-call rounds (`AI_MAX_TOOL_ROUNDS`), and server-injected `req.user.id` ownership scoping.
  - Local Markdown return-policy retriever (`policy/return-policy.md`) citing policy sections directly in AI responses.
- **Refund & Human-Review Controls**:
  - The AI agent only prepares a non-mutating **Refund Confirmation Card** quote; no payout is executed until the customer explicitly clicks **Confirm refund request** (`Idempotency-Key` required).
  - Requests `<= ₹5,000` execute through `SimulatedRefundProvider` (`PROCESSED`); requests `> ₹5,000` transition to `PENDING_REVIEW` and create an `OPEN` staff escalation for human approval/rejection.
  - Staff internal notes (`InternalNote`) are stored separately and never returned to customer endpoints or loaded into AI prompt context.

---

## Architecture & Human-Review Flow Diagrams

### System Architecture

```mermaid
flowchart LR
  C["Customer Browser (React + Vite)"] -->|"REST + Bearer JWT + HttpOnly Refresh Cookie"| API["Node.js + Express API (:4000)"]
  S["Staff / Admin Browser (React Console)"] -->|"REST + Bearer JWT + HttpOnly Refresh Cookie"| API

  subgraph Backend ["apps/api (Node.js 22+ / Express)"]
    API --> AUTH["Auth & RBAC Middleware"]
    API --> VAL["Zod Validators & Rate Limiters"]
    VAL --> SVC["Domain Services (Order, Ticket, Refund, Escalation)"]
    SVC --> AGENT["AI Agent Orchestrator"]
    AGENT --> TOOLS["Allowlisted Tool Handlers"]
    TOOLS --> SVC
    AGENT --> RAG["Local Policy Retriever (policy/return-policy.md)"]
    SVC --> REFUND["Simulated Refund Provider"]
    SVC --> AUDIT["AuditEvents & Redacted Pino Logs"]
  end

  AGENT -->|"AI_PROVIDER=gemini"| GEM["Google Gemini API (@google/genai)"]
  AGENT -->|"AI_PROVIDER=mock"| MOCK["Deterministic MockProvider"]
  SVC -->|"Prisma ORM + Row Locking"| DB[("PostgreSQL 16")]
```

### AI Agent, Tool Execution & Human-Review Flow

```mermaid
sequenceDiagram
  participant U as Customer
  participant W as React Web App
  participant A as Express API
  participant D as PostgreSQL
  participant G as AI Provider (Gemini / Mock)
  participant T as Allowlisted Tool Handler
  participant ST as Support Staff

  U->>W: Send message in support ticket
  W->>A: POST /api/v1/tickets/:id/messages
  A->>A: Verify JWT, CUSTOMER role & ticket ownership
  A->>D: Save CUSTOMER_VISIBLE message
  A->>D: Load bounded conversation history (excludes internal notes)
  A->>G: System prompt + bounded history + tool declarations
  G-->>A: Text reply or tool call proposal

  alt Read-only lookup / policy retrieval
    A->>T: Validate tool name & Zod args; inject req.user.id
    T->>D: Query owned order or search policy/return-policy.md
    T-->>A: Sanitized tool result
    A->>G: Return function response
    G-->>A: Final grounded reply with policy sources
  else Refund preparation (process_refund)
    A->>T: Validate ownership, DELIVERED status, 30-day window & balance
    T-->>A: Non-mutating quote + CONFIRM_REFUND card descriptor
    A-->>W: Persist AI message + structured actions[]
    U->>W: Click "Confirm refund request"
    W->>A: POST /api/v1/tickets/:id/refunds (Idempotency-Key)
    A->>D: Lock order row FOR UPDATE & re-verify policy/balance
    alt Amount <= INR 5,000
      A->>D: Create PROCESSING refund + AuditEvent
      A->>A: Invoke SimulatedRefundProvider
      A->>D: Transition to PROCESSED + AuditEvent
    else Amount > INR 5,000
      A->>D: Create PENDING_REVIEW refund + OPEN Escalation
      ST->>W: Open /staff/escalations/:id & review policy snapshot
      ST->>A: POST /api/v1/staff/escalations/:id/decision
      A->>D: Revalidate policy/balance & execute or reject simulated refund
    end
  end
  A-->>W: Updated messages, timeline, and refund/escalation state
```

> See also [docs/architecture.md](docs/architecture.md) for trust boundaries.

---

## Prerequisites

- **Node.js** `>= 22.0.0` and **npm** (workspaces are configured at the repository root)
- **Docker** and **Docker Compose** (for local PostgreSQL 16 or full containerized startup)
- **Google Gemini API key** (optional; required only when `AI_PROVIDER=gemini`—all tests and offline demos run with `AI_PROVIDER=mock`)

---

## Setup Steps

### Option A: Local Node Workspaces + Docker PostgreSQL (Recommended for Development)

1. **Configure environment variables** at the repository root (`.env` is gitignored):
   ```bash
   cp .env.example .env
   ```
   Edit `.env` to set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and either `AI_PROVIDER=mock` (no API key needed) or `AI_PROVIDER=gemini` with a valid `GEMINI_API_KEY`.

2. **Start PostgreSQL** via Docker Compose:
   ```bash
   docker compose up -d db
   ```

3. **Install dependencies** across root, `apps/api`, and `apps/web`:
   ```bash
   npm install
   ```

4. **Generate Prisma client, deploy database migrations, and seed demo data:**
   ```bash
   npm run db:generate
   npm run db:migrate:deploy
   npm run db:seed
   ```

5. **Start both the API and Web development servers:**
   ```bash
   npm run dev
   ```

### Option B: Full Stack via Docker Compose

```bash
docker compose up --build
```

This starts `commercecare-db` (`5432`), `commercecare-api` (`4000`), and `commercecare-web` (`5173`).

---

## Environment Variables

### Backend & Root (`.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | Yes | `development` | `development`, `test`, or `production` |
| `PORT` | Yes | `4000` | Express API listening port |
| `DATABASE_URL` | Yes | `postgresql://commercecare:commercecare_dev_password@localhost:5432/commercecare?schema=public` | PostgreSQL connection string used by Prisma |
| `JWT_ACCESS_SECRET` | Yes (prod) | Dev fallback only | Long random secret for signing JWT access tokens |
| `JWT_REFRESH_SECRET` | Yes (prod) | Dev fallback only | Distinct long random secret for refresh token hashing/signing |
| `ACCESS_TOKEN_TTL` | No | `15m` | Access JWT lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | No | `7` | Rotating refresh session lifetime in days |
| `CORS_ORIGIN` | Yes | `http://localhost:5173` | Comma-separated allowed browser origins |
| `WEB_ORIGIN` | No | `http://localhost:5173` | Frontend origin metadata |
| `COOKIE_SECURE` | Production | `false` | Set `true` behind HTTPS; keep `false` for local HTTP |
| `AI_PROVIDER` | Yes | `gemini` | `gemini` (Google Gemini API) or `mock` (deterministic local adapter) |
| `GEMINI_API_KEY` | Gemini mode | `""` | Google AI Studio key (kept strictly on backend) |
| `GEMINI_MODEL` | Gemini mode | `gemini-2.5-flash` | Gemini model ID passed to `@google/genai` |
| `AI_MAX_TOOL_ROUNDS` | No | `4` | Max agentic tool-call rounds per message (`1`–`6`) |
| `AI_REQUEST_TIMEOUT_MS` | No | `30000` | AI request timeout in milliseconds (`>= 1000`) |
| `RETURN_WINDOW_DAYS` | No | `30` | Inclusive return eligibility window in days after delivery |
| `REFUND_REVIEW_THRESHOLD_INR` | No | `5000` | Refund amounts above this threshold require staff escalation review |
| `LOG_LEVEL` | No | `info` | Pino log level (`silent` in `test`) |
| `POLICY_FILE_PATH` | No | `policy/return-policy.md` | Path to local Markdown return policy file for RAG |
| `OPENAPI_FILE_PATH` | No | `docs/openapi.yaml` | Path to OpenAPI 3.0.3 YAML served at `/api-docs` |

### Frontend (`apps/web`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_BASE_URL` | No | `http://localhost:4000/api/v1` | Backend REST API base URL used by `apps/web/src/lib/apiClient.js` |

---

## Database Setup, Migrations & Seed Data

All Prisma commands are exposed via root npm scripts:

| Command | Description |
|---|---|
| `npm run db:generate` | Generates the Prisma Client from `apps/api/prisma/schema.prisma` |
| `npm run db:migrate:deploy` | Applies committed migrations (`apps/api/prisma/migrations/20260101000000_init`) without prompting |
| `npm run db:migrate` | Creates and applies a new development migration (`prisma migrate dev`) |
| `npm run db:seed` | Runs the idempotent seed script (`apps/api/prisma/seed.js`) |
| `npm run db:reset` | **Destructive:** drops/recreates the database, re-applies migrations (run `npm run db:seed` afterward) |

### Seeded Demo Data (`apps/api/prisma/seed.js`)

The seed script is safe to run multiple times (`upsert` / existence checks) and provisions:

1. **4 Demo User Accounts** (local evaluation only):

| Role | Name | Email | Password |
|---|---|---|---|
| `CUSTOMER` | Ananya Sharma | `ananya.sharma@demo.commercecare.local` | `DemoCustomer!2026` |
| `CUSTOMER` | Rohan Verma | `rohan.verma@demo.commercecare.local` | `DemoCustomer!2026` |
| `SUPPORT` | Priya Nair | `priya.nair@staff.commercecare.local` | `DemoStaff!2026` |
| `ADMIN` | Vikram Rao | `vikram.rao@staff.commercecare.local` | `DemoAdmin!2026` |

2. **7 Sample Orders** covering every policy scenario:
   - `ORD-2026-1001` (Ananya): `DELIVERED` 7 days ago, `₹3,200.00` — eligible for instant simulated refund (`<= ₹5,000`).
   - `ORD-2026-1002` (Ananya): `DELIVERED` 5 days ago, `₹8,499.00` — triggers high-value human review (`> ₹5,000`).
   - `ORD-2026-1003` (Ananya): `DELIVERED` 45 days ago, `₹1,850.00` — outside the 30-day return window.
   - `ORD-2026-1004` (Ananya): `SHIPPED` (undelivered), `₹2,150.00` — ineligible until delivered.
   - `ORD-2026-1005` (Ananya): `DELIVERED` 12 days ago, `₹6,900.00` — pre-seeded with `PENDING_REVIEW` refund + `OPEN` escalation `TKT-2026-0001`.
   - `ORD-2026-2001` & `ORD-2026-2002` (Rohan): `DELIVERED` (`₹4,500.00`, with a `₹500.00` `PROCESSED` partial refund) and `PROCESSING` (`₹1,299.00`) for cross-customer isolation testing.
3. **3 Sample Tickets**, conversation messages, 1 `OPEN` escalation (`HIGH` priority), 1 private staff `InternalNote`, and 1 initial `AuditEvent`.

---

## Database Schema & ER Diagram

Defined in [apps/api/prisma/schema.prisma](apps/api/prisma/schema.prisma) and [docs/er-diagram.md](docs/er-diagram.md).

```mermaid
erDiagram
  User ||--o{ RefreshSession : "has sessions"
  User ||--o{ Order : "places"
  User ||--o{ Ticket : "opens"
  User ||--o{ Ticket : "assigned to"
  User ||--o{ Message : "sends"
  User ||--o{ Refund : "requests"
  User ||--o{ Refund : "reviews"
  User ||--o{ Escalation : "assigned to"
  User ||--o{ InternalNote : "authors"
  User ||--o{ AuditEvent : "actors"

  Order ||--o{ OrderItem : "contains"
  Order ||--o{ Ticket : "contextualizes"
  Order ||--o{ Refund : "has refunds"

  Ticket ||--o{ Message : "contains"
  Ticket ||--o{ Refund : "discusses"
  Ticket ||--o{ Escalation : "escalates to"
  Ticket ||--o{ InternalNote : "has internal notes"

  Refund ||--o| Escalation : "may trigger"

  User {
    uuid id PK
    string name
    string email UK
    string passwordHash
    enum role "CUSTOMER | SUPPORT | ADMIN"
    boolean isActive
    datetime createdAt
    datetime updatedAt
  }

  RefreshSession {
    uuid id PK
    uuid userId FK
    string tokenHash UK
    datetime expiresAt
    datetime revokedAt
    uuid replacedById
    datetime createdAt
  }

  Order {
    uuid id PK
    string orderNumber UK
    uuid customerId FK
    enum status "PLACED | PROCESSING | SHIPPED | DELIVERED | CANCELLED"
    datetime deliveryDate
    decimal totalAmount
    string currency
    datetime createdAt
    datetime updatedAt
  }

  OrderItem {
    uuid id PK
    uuid orderId FK
    string name
    string category
    int quantity
    decimal unitPrice
    decimal lineTotal
  }

  Ticket {
    uuid id PK
    string ticketNumber UK
    uuid customerId FK
    uuid orderId FK
    string subject
    string description
    enum category
    enum status "OPEN | IN_PROGRESS | WAITING_FOR_CUSTOMER | ESCALATED | RESOLVED | CLOSED"
    enum priority "LOW | MEDIUM | HIGH | URGENT"
    uuid assignedToId FK
    datetime createdAt
    datetime updatedAt
    datetime resolvedAt
  }

  Message {
    uuid id PK
    uuid ticketId FK
    enum senderType "CUSTOMER | AI | SUPPORT | SYSTEM"
    uuid senderUserId FK
    string content
    enum visibility "CUSTOMER_VISIBLE | INTERNAL"
    json metadata
    datetime createdAt
  }

  Refund {
    uuid id PK
    uuid orderId FK
    uuid ticketId FK
    uuid requestedById FK
    uuid reviewedById FK
    decimal amount
    string currency
    string reason
    enum status "PENDING_CONFIRMATION | PENDING_REVIEW | PROCESSING | PROCESSED | REJECTED | REJECTED_BY_POLICY | FAILED | CANCELLED"
    string decisionReason
    string idempotencyKey UK
    string idempotencyPayloadHash
    string providerReference
    json policySnapshot
    datetime requestedAt
    datetime reviewedAt
    datetime processedAt
  }

  Escalation {
    uuid id PK
    uuid ticketId FK
    uuid refundId FK
    string summary
    enum priority
    enum status "OPEN | IN_REVIEW | WAITING_FOR_CUSTOMER | APPROVED | REJECTED | RESOLVED"
    uuid assignedToId FK
    string decision
    string internalNote
    datetime createdAt
    datetime updatedAt
    datetime resolvedAt
  }

  InternalNote {
    uuid id PK
    uuid ticketId FK
    uuid authorId FK
    string body
    datetime createdAt
  }

  AuditEvent {
    uuid id PK
    uuid actorUserId FK
    string action
    string entityType
    string entityId
    string requestId
    json metadata
    datetime createdAt
  }
```

---

## Run Commands & Service URLs

### Root Workspace Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Run `apps/api` and `apps/web` concurrently |
| `npm run dev:api` | Run Express API in watch mode (`node --watch src/server.js`) |
| `npm run dev:web` | Run Vite React dev server (`:5173`) |
| `npm run build` | Build production frontend bundle (`apps/web/dist`) |
| `npm run lint` | Run ESLint across `apps/api` and `apps/web` |

### Local Service URLs

- **Web App (React + Vite):** `http://localhost:5173`
- **Express REST API Base:** `http://localhost:4000/api/v1`
- **Swagger / OpenAPI UI:** `http://localhost:4000/api-docs` (also `/api/v1/api-docs`)
- **Health Liveness:** `http://localhost:4000/health/live`
- **Health Readiness:** `http://localhost:4000/health/ready`
- **PostgreSQL:** `localhost:5432`

---

## Automated Tests & Quality Checks

All unit, integration, and E2E tests run deterministically with `AI_PROVIDER=mock` and require no Gemini API key:

```bash
# Unit tests (API + Web)
npm run test

# Backend integration tests (requires running & migrated PostgreSQL)
npm run test:api:integration

# End-to-end Playwright suite (requires running API + Web + Playwright browsers)
npm run test:e2e

# Lint & Production Build
npm run lint
npm run build
```

*(On Linux/macOS bash, prefix `AI_PROVIDER=mock` if your `.env` sets `AI_PROVIDER=gemini`.)*

---

## API Documentation

Interactive Swagger UI is served at **`http://localhost:4000/api-docs`** from the committed OpenAPI 3.0.3 specification in [docs/openapi.yaml](docs/openapi.yaml), which can also be imported directly into **Postman**, **Insomnia**, or **Bruno** as an API collection.

### Conventions, Auth & Envelope

- **Base URL:** `http://localhost:4000/api/v1`
- **Authentication:** `Authorization: Bearer <accessToken>` header for protected routes, plus `HttpOnly` refresh cookie `cc_refresh_token` scoped to `/api/v1/auth` (`credentials: include`).
- **Request Tracing:** Every response includes `X-Request-Id` and `meta.requestId`.
- **Standard Success Envelope:**
  ```json
  { "success": true, "data": { }, "meta": { "requestId": "..." } }
  ```
- **Standard Error Envelope:**
  ```json
  {
    "success": false,
    "error": { "code": "ERROR_CODE", "message": "Human readable message", "details": [] },
    "meta": { "requestId": "..." }
  }
  ```
- **Rate Limits:** Auth routes, AI message turns, and refund submissions have dedicated Express rate limiters (`apps/api/src/middleware/rateLimiters.js`).

### Health Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health/live` (and `/api/v1/health/live`) | Public | Process liveness, active `aiProvider`, `aiModel`, and `demoMode` |
| `GET` | `/health/ready` (and `/api/v1/health/ready`) | Public | Runs `SELECT 1` against PostgreSQL (`200` ready / `503` unavailable) |

### Authentication Endpoints (`/api/v1/auth`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Register a new `CUSTOMER` account (`name`, `email`, `password` min 8 chars) |
| `POST` | `/auth/login` | Public | Sign in; returns `{ user, accessToken }` and sets `cc_refresh_token` cookie |
| `POST` | `/auth/refresh` | Cookie | Rotates refresh token and issues a new short-lived access token |
| `POST` | `/auth/logout` | Cookie | Revokes current refresh session and clears cookie |
| `GET` | `/auth/me` | Bearer | Returns the authenticated user's profile |

### Customer Endpoints (`/api/v1`, Role: `CUSTOMER`)

All customer endpoints strictly filter records by `req.user.id` and return `404` for resources owned by another user.

| Method | Path | Description |
|---|---|---|
| `GET` | `/dashboard` | Account summary counts (`totalOrders`, `openTickets`, `pendingRefunds`) and recent items |
| `GET` | `/orders` | Paginated orders owned by the customer (`?page=1&limit=15`) |
| `GET` | `/orders/:orderId` | Order detail (supports UUID or `orderNumber` like `ORD-2026-1001`) with items, tickets, refunds |
| `GET` | `/tickets` | Paginated tickets owned by the customer |
| `POST` | `/tickets` | Create a support ticket (`subject`, `category`, `description`, optional `orderId`) |
| `GET` | `/tickets/:ticketId` | Customer-visible ticket detail (never includes `InternalNote` records) |
| `GET` | `/tickets/:ticketId/messages` | Customer-visible conversation thread (`visibility = CUSTOMER_VISIBLE`) |
| `POST` | `/tickets/:ticketId/messages` | Post customer message (`{ content }`) and run the backend AI agent turn (`503` if provider fails; customer message stays saved) |
| `POST` | `/tickets/:ticketId/refunds/quote` | Validate eligibility and compute a non-mutating refund quote (`orderId`, optional `amount`, `reason`) |
| `POST` | `/tickets/:ticketId/refunds` | Submit explicitly confirmed refund (`orderId`, `amount`, `reason`, optional `quoteId`). **Requires `Idempotency-Key` header** (`201` created, `200` idempotent replay, `409` payload mismatch, `422` policy rejection) |
| `GET` | `/refunds` | Paginated refunds requested by the customer |
| `GET` | `/refunds/:refundId` | Single refund detail, policy status, escalation status, and timeline timestamps |

### Staff & Admin Endpoints (`/api/v1/staff`, Role: `SUPPORT` or `ADMIN`)

| Method | Path | Role | Description |
|---|---|---|---|
| `GET` | `/staff/tickets` | `SUPPORT`, `ADMIN` | Search/filter ticket queue (`q`, `status`, `priority`, `category`, `assignedTo`, `page`, `limit`) + operational metrics |
| `GET` | `/staff/tickets/:ticketId` | `SUPPORT`, `ADMIN` | Full ticket detail including conversation transcript, order items, escalations, and private `internalNotes` |
| `PATCH` | `/staff/tickets/:ticketId` | `SUPPORT`, `ADMIN` | Update ticket `status`, `priority`, or `assignedToId` |
| `POST` | `/staff/tickets/:ticketId/notes` | `SUPPORT`, `ADMIN` | Add a private staff-only `InternalNote` (`{ body }`) |
| `GET` | `/staff/escalations` | `SUPPORT`, `ADMIN` | List and filter escalations (`status`, `priority`, `page`, `limit`) |
| `GET` | `/staff/escalations/:escalationId` | `SUPPORT`, `ADMIN` | Escalation detail with linked refund, `policySnapshot` evidence, and conversation context |
| `POST` | `/staff/escalations/:escalationId/decision` | `SUPPORT`, `ADMIN` | Record decision (`APPROVE`, `REJECT`, or `REQUEST_INFORMATION`) with required `note`; `APPROVE` revalidates policy/balance and executes simulated refund |
| `POST` | `/staff/refunds/:refundId/decision` | `SUPPORT`, `ADMIN` | Direct staff refund decision (`APPROVE` / `REJECT`) with server-side revalidation |
| `GET` | `/staff/audit-events` | `ADMIN` only | Paginated sanitized audit event log |

### Quick `curl` Example (Customer Login + Order Check + Idempotent Refund)

```bash
# 1. Sign in and capture access token
TOKEN=$(curl -s -X POST http://localhost:4000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ananya.sharma@demo.commercecare.local","password":"DemoCustomer!2026"}' \
  | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.data.accessToken)")

# 2. Fetch order details
curl -s http://localhost:4000/api/v1/orders/ORD-2026-1001 \
  -H "Authorization: Bearer $TOKEN"

# 3. Create a support ticket & ask the AI assistant
TICKET_ID=$(curl -s -X POST http://localhost:4000/api/v1/tickets \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"subject":"Kettle spout chipped","category":"RETURN_REFUND","description":"Arrived damaged."}' \
  | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.data.ticket.id)")

curl -s -X POST "http://localhost:4000/api/v1/tickets/$TICKET_ID/messages" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"content":"Please check ORD-2026-1001 and refund ₹3200"}'
```

---

## Project Structure & Additional Docs

```text
.
├── apps/
│   ├── api/                 # Express REST API, Prisma schema/migrations/seed, AI orchestrator & RAG
│   └── web/                 # React + Vite frontend (Swiss design system)
├── docs/
│   ├── architecture.md      # System architecture, sequence diagram & trust boundaries
│   ├── er-diagram.md        # Entity-relationship diagram
│   ├── openapi.yaml         # OpenAPI 3.0.3 specification (importable API collection)
│   └── demo-walkthrough.md  # Step-by-step 5–10 minute demo script
├── policy/
│   └── return-policy.md     # Local Markdown return & refund policy corpus for RAG
├── tests/e2e/               # Playwright end-to-end tests
├── docker-compose.yml       # PostgreSQL, API, and Web services
└── package.json             # Workspace scripts
```
