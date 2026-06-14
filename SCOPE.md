# Project Scope & Boundaries

This document defines the business rules, boundaries, constraints, and assumptions implemented in the Shared Expenses App.

---

## 1. Group Membership & Timeline Rules

### The Timeline Problem
In shared living arrangements, flatmates move in and out. The app solves this by validating every transaction date against the participant's membership timeline:
- **`joinedAt`**: The date the user joined the group.
- **`leftAt`**: The date the user left the group (nullable if they are still an active member).

### Conflict Rules
- **DATE_MEMBERSHIP_CONFLICT (BLOCKING)**: If an expense transaction is dated *after* a participant has left the group, the system blocks the database write. The importer must either reject the row or override/fix it.
- **DATE_MEMBERSHIP_CONFLICT (WARNING)**: If an expense is dated *before* a participant joined the group, the system raises a warning but allows overriding (to support pre-move-in deposits).
- **Guests**: One-off guests (users not permanently registered in the membership timeline) can participate in splits without triggering date violations, acting as temporary participants.

---

## 2. CSV Import Anomaly Scanner

The import pipeline scans raw data rows and labels anomalies under two severities:
1. **BLOCKING**: Must be resolved before the batch can be applied to the database.
   - `MISSING_PAYER`: No paid_by value.
   - `MISSING_CURRENCY`: No currency value.
   - `AMBIGUOUS_DATE`: Dates like `04-05-2026` (where day and month are both <= 12) or missing years.
   - `ALIAS_CONFLICT`: User name in CSV does not match any registered group member or known alias.
   - `INVALID_SPLIT_TOTAL`: Percentage splits that do not sum to exactly 100%.
2. **WARNING**: Important warnings that can be approved as-is.
   - `DUPLICATE_ROW`: Row matches another in date, payer, amount, and text description.
   - `NEGATIVE_AMOUNT`: Amount is less than zero (refunds/reversals).
   - `ZERO_AMOUNT`: Amount is exactly zero.
   - `SPLIT_TYPE_DETAILS_CONFLICT`: Split type is "equal" but custom share details are provided.

---

## 3. Financial Mechanics

### Currency Normalization
- All mathematical debt calculations are normalized to **INR** (base currency).
- USD amounts are converted using the active `ExchangeRate` stored in the database.
- Batch imports containing USD rows check for the existence of `USD->INR` and `INR->USD` rates. If missing, the apply step is blocked until the rate is added in the Settings panel.

### Debt Simplification Algorithm
- Extracted into a pure mathematical handler: `computePureSettlements`.
- Implements a greedy flow solver:
  1. Computes the net balance (inflow minus outflow) for each user.
  2. Splits users into two lists: **Debtors** (negative balance) and **Creditors** (positive balance), sorted by magnitude.
  3. Greedily pairs the largest debtor with the largest creditor.
  4. Reduces the debt by the minimum of their absolute balances, updates their values, and repeats until all balances are settled within a 0.01 margin.

---

## 4. Deletion Approval Security

To prevent fraudulent manipulation of the shared ledger:
- **Soft Delete**: Deleting an expense or payment sets `isDeleted: true` and requests permission in an approval queue.
- **Peer Approval**: Deletions are only finalized once another group member approves.
- **Self-Approval Block**: The system compares `requestedById` with the active user session. If they match, the request is rejected with a `403 Forbidden` error.
