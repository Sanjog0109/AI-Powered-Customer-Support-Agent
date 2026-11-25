# CommerceCare Demo Walkthrough Script (5–10 Minutes)

> **Note:** All customers, orders, policy rules, and refund transactions in this application are local demonstration data only. No real payment processor or merchant system is connected.

## Local Demo Credentials

| Role | Email | Password | Notes |
|---|---|---|---|
| Customer 1 | `ananya.sharma@demo.commercecare.local` | `DemoCustomer!2026` | Has eligible (`<= ₹5,000`), high-value (`> ₹5,000`), expired (`> 30 days`), and undelivered (`SHIPPED`) orders |
| Customer 2 | `rohan.verma@demo.commercecare.local` | `DemoCustomer!2026` | Separate customer used to verify cross-customer isolation |
| Support Staff | `priya.nair@staff.commercecare.local` | `DemoStaff!2026` | Support agent access to ticket & escalation queues |
| Admin | `vikram.rao@staff.commercecare.local` | `DemoAdmin!2026` | Full staff permissions + sanitized audit event log |

## Walkthrough Steps

1. **Customer Sign-In & Dashboard (1 min)**
   - Open `http://localhost:5173/login` and sign in as Ananya (`ananya.sharma@demo.commercecare.local`).
   - Show the Swiss clean minimalist interface (`#FFFFFF` / `#F7F7F8` with Yves Klein Blue accents), the demo environment notice, recent orders, open tickets, and refund statuses.
2. **Order Inspection (1 min)**
   - Open `/app/orders` and inspect order statuses (`DELIVERED`, `SHIPPED`, expired delivery date).
   - Open an eligible order (`ORD-2026-1001`, ₹3,200) and note its line items and delivery date.
3. **Support Ticket & AI Conversation (2 min)**
   - Navigate to `/app/tickets/new`, create a `RETURN_REFUND` ticket without initially linking an order, and ask: *"I want to check my refund options."*
   - Observe the AI agent asking for clarification (missing order number) instead of guessing or invoking order/refund tools.
   - Reply with `ORD-2026-1001` and ask about the return window. Observe the agent invoking `get_order_details` and `search_return_policy`, citing the 30-day sample policy window.
4. **Explicit Refund Quote & Confirmation (`<= ₹5,000`) (1.5 min)**
   - Ask for a refund of `₹3,200` on `ORD-2026-1001`.
   - Show the structured **Refund Confirmation Card** rendered from the backend quote—nothing is executed until the customer clicks **Confirm refund request**.
   - Click **Confirm refund request**; observe the simulated refund reference and updated **Case Timeline Rail**.
5. **High-Value Refund Escalation (`> ₹5,000`) (1.5 min)**
   - In a ticket referencing `ORD-2026-1002` (₹8,499, delivered 5 days ago), request a full refund of `₹8,499`.
   - Confirm the quote. Because the amount exceeds ₹5,000, the backend creates a `PENDING_REVIEW` refund and an `OPEN` escalation without calling the simulated refund provider.
6. **Staff Review Console & Decision (2 min)**
   - Sign out and sign in as Support Staff (`priya.nair@staff.commercecare.local`) at `/login`.
   - Open `/staff/tickets`, filter by status/priority, open the escalated ticket, and add a private **Internal Note** (verify it never appears to the customer).
   - Open `/staff/escalations`, review the order summary, policy snapshot (`HIGH_VALUE_REVIEW_THRESHOLD`), and requested ₹8,499 amount.
   - Click **Approve**, confirm in the dialog, and observe backend revalidation + simulated refund execution (`PROCESSED`).
7. **Customer Verification & Isolation Check (1 min)**
   - Sign back in as Ananya and open `/app/refunds` or the ticket timeline to see the updated `PROCESSED` status and simulated provider reference (without any internal staff note).
   - Sign in as Rohan (`rohan.verma@demo.commercecare.local`) and attempt to navigate to Ananya's order/ticket ID to verify access is blocked (`404`).
