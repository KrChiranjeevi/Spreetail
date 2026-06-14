# Shared Expenses App

A production-grade, full-stack expense sharing application built using **Next.js**, **TypeScript**, **Tailwind CSS**, and **PostgreSQL** (via **Prisma ORM**). It solves the complex real-world financial logistics of shared living arrangements where group membership changes over time.

---

## 📖 Table of Contents
1. [What is this project?](#-what-is-this-project)
2. [Why was it designed this way?](#-why-was-it-designed-this-way)
3. [How do the core algorithms work?](#-how-do-the-core-algorithms-work)
4. [How to use the app (Step-by-Step)](#-how-to-use-the-app-step-by-step)
5. [Setup & Installation](#-setup--installation)
6. [Running Unit Tests](#-running-unit-tests)
7. [Codebase Directory Walkthrough](#-codebase-directory-walkthrough)

---

## 🔍 What is this project?

Four flatmates—Aisha, Rohan, Priya, and Meera—tracked their shared house expenses in a spreadsheet since February. Over time, the data became a complete mess:
- **Dynamic Membership**: Meera moved out at the end of March, and Sam moved in mid-April. A guest named Dev joined them for a temporary trip.
- **Messy Data**: The CSV export contained duplicates, ambiguous date formats (e.g., `04-05-2026`), negative values (refunds), missing values, and a repayment incorrectly logged as a split expense.
- **Exchange Rates**: The trip involved spending in US Dollars (USD), but the spreadsheet treated a dollar as a rupee (1:1), which is mathematically incorrect.

This application provides a **highly secure, interactive pipeline** to import their messy CSV data, detect and resolve anomalies on-the-fly, calculate exact net balances, simplify debts, and prevent fraudulent modifications via a peer-approval deletion workflow.

---

## 💡 Why was it designed this way?

### 1. Relational Database (PostgreSQL) instead of NoSQL (MongoDB)
Shared expenses, group memberships, transactions, and peer approvals are highly relational. Enforcing strict schema validation, foreign key constraints (e.g., cascading deletions), and transactional rollbacks is critical for financial applications. NoSQL databases lack these relational safeguards, which could lead to balance drift or orphan records.

### 2. Dynamic Membership Timelines (`joinedAt` / `leftAt`)
Standard expense split apps assume group membership is static. Our app models membership as a timeline. When splitting an expense, the system automatically checks the transaction date against each participant's active timeline. If someone wasn't a member on that date, it flags an anomaly.

### 3. Custom CSV State Machine Parser
Standard string splitting (`line.split(',')`) fails on columns with nested quotes and commas (e.g., `"Rent, electricity & swiggy"` or `"1,200"`). We designed a character-by-character parser that correctly tracks quotes, escaping double quotes and keeping cell strings intact.

### 4. Non-Self-Approvable Soft Deletes
To avoid situations where a user maliciously deletes a shared transaction to lower their debt, the app enqueues deletion requests. Another member must approve the deletion before it takes effect. The backend strictly checks that `approval.requestedById !== session.userId`.

---

## ⚙️ How do the core algorithms work?

### 1. Anomaly Scanner (`detectRowAnomalies`)
Every uploaded CSV row runs through our validation engine:
- **BLOCKING Anomalies**: Prevent DB commits. Examples: `MISSING_PAYER`, `MISSING_CURRENCY`, `AMBIGUOUS_DATE`, `ALIAS_CONFLICT` (unknown user), and `INVALID_SPLIT_TOTAL` (percentage splits not summing to 100%).
- **WARNING Anomalies**: Alert the user but can be approved as-is. Examples: `DUPLICATE_ROW` (detected via description similarity and transaction details), `NEGATIVE_AMOUNT` (refunds), and `ZERO_AMOUNT`.

### 2. Greedy Debt Simplification (`computePureSettlements`)
To avoid everyone paying everyone, we implement a flow network solver (Greedy Splitwise Algorithm):
1. Sum all inputs and outputs to calculate a net balance for each user.
2. Group users into **Debtors** (negative balance) and **Creditors** (positive balance), sorted from largest to smallest.
3. Greedily match the largest debtor with the largest creditor.
4. Settle the debt by the minimum of their absolute balances, update the lists, and repeat until all balances are resolved within a ₹0.01 threshold.

### 3. Transaction Lineage Trace (`computePureDrillDownTrace`)
Calculates every transaction's exact mathematical contribution to a user's net balance, displaying the date, description, currency conversion, user's role (payer, participant, or receiver), and the resulting net debit/credit.

---

## 📱 How to use the app (Step-by-Step)

### Step 1: Demo Quick-Login
On the `/login` screen, click on **Aisha** or **Rohan**'s quick login card to instantly sign in without entering credentials.

### Step 2: Access the Workspace
You will arrive at the dashboard showing the global net balance summary. Click on the **Sweet Home** group card to open the workspace.

### Step 3: Parse and Scan CSV
1. Click the **Import CSV logs** tab.
2. Click **Load Seed Demo CSV** to paste the raw, messy spreadsheet data.
3. Click **Parse & Scan**.

### Step 4: Resolve and Apply Batch
1. Scroll down to review the detected warning and blocking anomalies.
2. For warnings (e.g., Duplicate Swiggy Dinner), click **Approve As-Is**.
3. For blockers (e.g., Ambiguous Date or Date Membership Conflict), click **Fix/Override** and select the correct option, or click **Reject Line** to exclude the row.
4. Click **Save Resolutions**, then click **Apply Import**.

### Step 5: Check Balances & Debt Simplification
Go to the **Balances & P2P** tab to view:
- The simplified settlements (e.g., *Priya pays Aisha ₹34,200*).
- Click on any user card to view their transaction lineage trace.

### Step 6: Peer Deletion Request
1. Go to the **Transactions** tab, find an expense, and click the Trash icon (Request Deletion).
2. Go to **Settings & Approvals** tab and scroll to the approval queue.
3. Notice that trying to approve your own deletion request will display a permission error.
4. Log out, log back in as a peer (e.g., Rohan), navigate to the approvals tab, and click **Approve** to finalize the deletion.

---

## 🚀 Setup & Installation

### 1. Prerequisites
- **Node.js** (v18+)
- **PostgreSQL** running locally

### 2. Environment Setup
Create a `.env` file in the root directory:
```env
DATABASE_URL="postgresql://postgres:123456@localhost:5432/spreetail?schema=public"
JWT_SECRET="super-secret-key-change-in-production"
```

### 3. Setup Command Execution
```bash
# Install dependencies
npm install

# Push database schema
npx prisma db push

# Seed default database users, timelines, and rates
npx prisma db seed

# Run local development server
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Running Unit Tests
Execute the pure mathematical engine tests locally:
```bash
npx tsx src/tests/runner.ts
```

---

## 📂 Codebase Directory Walkthrough

- **[`src/lib/csv-parser.ts`](file:///c:/Spreetail/src/lib/csv-parser.ts)**: Handles character-by-character CSV cell parsing.
- **[`src/lib/anomaly-detector.ts`](file:///c:/Spreetail/src/lib/anomaly-detector.ts)**: Custom anomaly scanner rules.
- **[`src/lib/balance-engine.ts`](file:///c:/Spreetail/src/lib/balance-engine.ts)**: Core debt simplification and trace lineage solver.
- **[`src/app/groups/[id]/page.tsx`](file:///c:/Spreetail/src/app/groups/[id]/page.tsx)**: Main workspace layout.
- **[`src/app/api/approvals/route.ts`](file:///c:/Spreetail/src/app/api/approvals/route.ts)**: Deletion queue authorization gateway.
