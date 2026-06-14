# AI Usage & Verification Logs

This document provides transparency on the utilize of AI assistance (via Google Gemini/Antigravity) in scaffolding, implementing, and verifying the Shared Expenses App.

---

## 1. AI Task Delegation

AI assistance was utilized for the following aspects of development:
1. **Scaffolding**: Initial database schema generation (Prisma models) and standard authentication middleware layouts.
2. **Logic Extraction**: Refactoring the balance calculations and debt simplification engines into pure, isolated mathematical functions.
3. **TypeScript Alignment**: Resolving strict type checking errors and union types on composite ledger objects.
4. **Test Harness**: Generating the unit test suite (`src/tests/runner.ts`) to verify business logic rules.

---

## 2. Iterative Verification Loop

During development, an autonomous browser agent and command executor ran several validation routines:
- **Type Checking**: Verified that `npx tsc --noEmit` yields zero warnings or errors.
- **Mathematical Integrity**: Ran a Node.js-based test suite that checks the parser, anomaly detector, and greed flow algorithm.
- **User Flow Verification**: An automated browser subagent logged in, completed the CSV parser anomaly resolution pipeline, verified repayments, requested deletions, and confirmed that self-approval was blocked at the API boundary.

---

## 3. Key Prompts & Iterations

### Database Connection Configuration
- **Issue**: Standard Prisma schemas connection configurations can throw resolution warnings in Prisma 7.
- **AI Recommendation**: Downgrade client and dev dependencies to `v5.22.0` to preserve the standard `url = env("DATABASE_URL")` format.

### Type-Safe Union Ledger Array
- **Issue**: Accessing `txn.description` failed because the array combined both `Expense` (has description) and `Payment` (does not have description).
- **AI Recommendation**: Use type assertions and conditional checks:
  ```typescript
  <span>{isExp ? (txn as any).description : ((txn as any).notes || 'Repayment')}</span>
  ```
