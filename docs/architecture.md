# CommerceCare Architecture

## System Overview

CommerceCare is a monorepo composed of a React + Vite customer/staff web application (`apps/web`), a Node.js + Express REST API (`apps/api`), a local Markdown return-policy retriever, a simulated refund provider, and a PostgreSQL database managed by Prisma ORM.

```mermaid
flowchart LR
  C[Customer Browser - React] -->|HTTPS / REST + Bearer JWT + HttpOnly Refresh Cookie| API[Node.js + Express API]
  S[Staff Browser - React Console] -->|HTTPS / REST + Bearer JWT + HttpOnly Refresh Cookie| API
  API --> AUTH[Auth + RBAC Middleware]
  API --> VAL[Zod Request Validators]
  API --> APP[Domain Services]
  APP --> DB[(PostgreSQL + Prisma)]
  APP --> REFUND[Simulated Refund Provider]
  APP --> AGENT[Gemini Agent Orchestrator]
  AGENT --> GEM[Google Gemini API via @google/genai]
  AGENT --> MOCK[Deterministic MockProvider]
  AGENT --> RAG[Local Markdown Policy Retriever]
  AGENT --> TOOLS[Allowlisted Backend Tool Handlers]
  TOOLS --> APP
  APP --> AUDIT[AuditEvents + Redacted Pino Logs]
```

## Customer Conversation and Refund Confirmation Flow

```mermaid
sequenceDiagram
  participant U as Customer
  participant W as React Web App
  participant A as Express API
  participant D as PostgreSQL
  participant G as AI Provider (Gemini / Mock)
  participant T as Allowlisted Tool Handler

  U->>W: Send message in ticket
  W->>A: POST /api/v1/tickets/:id/messages
  A->>A: Verify JWT, CUSTOMER role, ticket ownership
  A->>D: Persist CUSTOMER_VISIBLE customer message
  A->>D: Load bounded ticket conversation history (no internal notes)
  A->>G: System instruction + bounded history + allowed declarations
  G-->>A: Text reply or function call proposal
  alt Read-only lookup / policy retrieval
    A->>T: Validate tool name & Zod args; inject authContext.userId
    T->>D: Query owned order / local policy excerpts
    T-->>A: Sanitized tool response
    A->>G: Send function response back
    G-->>A: Final natural-language reply
  else Refund preparation (process_refund)
    A->>T: Validate ownership, delivery, 30-day window, balance
    T-->>A: Quote + explicit confirmation action descriptor (no provider call)
    A-->>W: Persist AI message + structured actions[]
    U->>W: Click "Confirm refund request"
    W->>A: POST /api/v1/tickets/:id/refunds (Idempotency-Key)
    A->>D: Lock order row FOR UPDATE, re-verify policy & balance
    alt Amount <= INR 5,000
      A->>D: Create PROCESSING refund + AuditEvent
      A->>A: Invoke SimulatedRefundProvider
      A->>D: Transition to PROCESSED + AuditEvent
    else Amount > INR 5,000
      A->>D: Create PENDING_REVIEW refund + Escalation + AuditEvent
    end
  end
  A-->>W: Saved response, actions, updated ticket state
```

## Trust Boundaries

1. **Browser (`apps/web`)**: Holds no Gemini API key, no database credentials, and only short-lived in-memory access tokens (refresh tokens reside in `HttpOnly` cookies).
2. **Express Middleware**: Derives `req.user.id` and `req.user.role` strictly from verified JWTs and enforces route-level role guards plus service-level resource ownership.
3. **AI Orchestrator**: Treats model outputs and retrieved policy chunks as untrusted data. Tool calls must match a hardcoded allowlist and pass strict Zod schemas before invoking narrow domain service methods scoped to `req.user.id`.
4. **Refund Engine**: The model can only prepare a quote/confirmation card. All eligibility rules, `Decimal` math, row locking (`SELECT ... FOR UPDATE`), idempotency keys, and the ₹5,000 human-review threshold are enforced in `RefundService`.
