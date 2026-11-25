# CommerceCare Entity-Relationship Diagram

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
    enum role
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
    enum status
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
    enum status
    enum priority
    uuid assignedToId FK
    datetime createdAt
    datetime updatedAt
    datetime resolvedAt
  }

  Message {
    uuid id PK
    uuid ticketId FK
    enum senderType
    uuid senderUserId FK
    string content
    enum visibility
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
    enum status
    string decisionReason
    string idempotencyKey UK
    string providerReference
    json policySnapshot
    datetime requestedAt
    datetime reviewedAt
    datetime processedAt
    datetime createdAt
    datetime updatedAt
  }

  Escalation {
    uuid id PK
    uuid ticketId FK
    uuid refundId FK
    string summary
    enum priority
    enum status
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
