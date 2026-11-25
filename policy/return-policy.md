# CommerceCare Sample Return and Refund Policy

**Policy Version:** 2026.1-demo  
**Effective Date:** 2026-01-01  
**Currency:** INR (₹)

## Sample Policy Disclaimer

This is a **sample merchant return and refund policy** created strictly for local demonstration and evaluation of the CommerceCare application. It does not represent the terms of any real retailer, payment processor, or legal agreement. All orders are seeded demo records and all refunds are simulated locally.

## Purpose and Scope

This policy governs return and refund requests submitted through CommerceCare customer support tickets for eligible seeded orders. All eligibility checks, remaining balance calculations, and review thresholds are enforced authoritatively by backend services.

## Eligible Orders

An order is eligible for a return or refund request only when all of the following conditions are met:

- The order belongs to the authenticated customer making the request.
- The order status is `DELIVERED`.
- Orders with status `PLACED`, `PROCESSING`, `SHIPPED`, or `CANCELLED` are not eligible for return refunds.
- The order has a recorded non-null `deliveryDate`.

## Return and Refund Request Window

- Customers may request a return or refund within **30 calendar days from the recorded delivery date**, inclusive of the 30th day after delivery.
- Requests submitted 31 or more calendar days after the recorded delivery date are **outside the return window** and will be declined automatically by policy.

## Refundable Amount Calculation

- Refund amounts must be strictly greater than zero (`> ₹0.00`).
- The maximum refundable amount for an order is the paid `totalAmount` minus the sum of any already `PROCESSED`, `PROCESSING`, or `PENDING_REVIEW` refunds on that order.
- Partial refunds are permitted up to the remaining refundable balance.
- Requests exceeding the remaining refundable balance are rejected.

## High-Value Refund Review Threshold

- Eligible refund requests of **₹5,000.00 or less** (`<= ₹5,000`) may proceed through the automated simulated refund path once the customer explicitly confirms the quote.
- Any eligible refund request **strictly greater than ₹5,000.00** (`> ₹5,000`) requires **human staff review and approval**.
- High-value requests are placed in `PENDING_REVIEW` status and an escalation is created for support staff; the simulated refund provider is never invoked before staff approval.

## Category Exclusions

- Under the default sample policy, **no product categories are excluded** (Electronics, Home & Kitchen, Apparel, Stationery, Accessories, Books, and Lifestyle items are all eligible if the order satisfies the delivery and 30-day window rules).
- Damaged-in-transit, defective, wrong-item, and standard return reasons are accepted for eligible delivered orders within the 30-day window.

## Processing Simulation and Customer Communication

- Customers must review a refund quote and explicitly activate confirmation before a refund request is created.
- Every confirmed refund submission uses an idempotency key to prevent duplicate transactions on retries.
- Approved and auto-eligible refunds are executed by a local simulated refund provider and assigned a simulated reference ID; no real bank, card network, or payment rail is contacted.
- Staff reviewers may approve, reject, or request additional information on escalated cases. Decisions and timestamps are recorded in the refund timeline and audit log.
