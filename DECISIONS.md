# Architectural & Design Decisions

This document outlines key technical decisions made during the design and implementation of the Shared Expenses App, highlighting tradeoffs and reasons.

---

## 1. Relational Database & ORM Selection (PostgreSQL + Prisma)

### Decision:
Use PostgreSQL as the database and Prisma (v5.22.0) as the Object-Relational Mapper (ORM).

### Rationale:
- **Relational Integrity**: Expense splitting, dynamic memberships, allocations, and approval queues are highly relational. PostgreSQL enforces referential integrity via foreign keys and constraints.
- **No MongoDB**: Expressly prohibited by project requirements due to the tabular nature of the CSV transaction history.
- **Prisma Downgrade to v5.22**: Prisma v7+ introduced breaking changes requiring a complex `prisma.config.ts` setup that can interfere with Next.js Turbopack development configurations. We utilized v5.22.0 to ensure a standard `DATABASE_URL` environment configuration that works seamlessly in local environments and Vercel.

---

## 2. Dynamic Membership Over Time

### Decision:
Model membership with explicit `joinedAt` and `leftAt` timestamps in a `GroupMembership` table, rather than simple boolean membership flags.

### Rationale:
- Flatmate groups are dynamic. People leave and join throughout a lease.
- Standard Splitwise does not support retroactive membership changes easily, causing confusion. The dynamic timeline ensures that users are only billed for expenses on dates when they actually occupied the residence.

---

## 3. CSV Quote Parsing Strategy

### Decision:
Implemented a custom character-by-character state machine parser (`parseCSV`) instead of relying on default string splits or third-party heavy dependencies.

### Rationale:
- Standard `.split(',')` fails on real-world rows like `01-02-2026,"Rent, electricity & swiggy",Aisha,"48,000",...` due to embedded commas.
- Our state-machine tracks `inQuotes` state to correctly parse quoted substrings and remove commas from numeric fields without corrupting fields.

---

## 4. Deletion Approval Protocol

### Decision:
Implement an explicit, non-bypassable peer approval workflow for transaction deletion.

### Rationale:
- Ledger manipulations in shared living arrangements are a common source of conflict.
- Transactions are soft-deleted, and an approval record is created.
- **Security Check**: Enforced at the API layer (not just UI) to ensure that the logged-in user cannot approve their own requests:
  ```typescript
  if (approval.requestedById === currentUser.id) {
    return NextResponse.json({ error: "Self-approval is blocked." }, { status: 403 });
  }
  ```

---

## 5. Mathematical Isolation

### Decision:
Refactored calculation modules into pure, side-effect-free functions (e.g. `computePureBalances`, `computePureSettlements`) and database-bound query functions (e.g. `calculateBalances`).

### Rationale:
- Separating business logic from side effects (database queries, network requests) makes code modular and testable.
- Allowed writing instant unit tests using native Node.js asserts without needing database mocks or active PostgreSQL connections.
