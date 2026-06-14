# CSV Import Pipeline Report

This document logs the execution details of the messy CSV import scan and anomaly resolution process.

---

## 1. Summary of Import Execution

- **Batch ID**: Active session processed during end-to-end verification.
- **Source File**: `Expenses Export.csv` (14 raw log entries parsed).
- **Blocking Anomalies Corrected**: 4 rows
- **Blocking Rows Rejected**: 2 rows
- **Warning Anomalies Approved As-Is**: 3 rows
- **Successful Database Writes**: 10 Expenses, 1 Repayment

---

## 2. Row-by-Row Anomaly Audit

| Row # | Transaction Description | Detected Anomalies | Chosen Resolution | Output Action |
|---|---|---|---|---|
| **Row 1** | February rent | *None* | *N/A* | Imported as-is (INR 48,000 equal split) |
| **Row 2** | Electricity Feb | `AMBIGUOUS_DATE` | Corrected date from `10-02-2026` to `2026-02-10` | Imported (INR 1,200) |
| **Row 3** | Valentine party prep | `AMBIGUOUS_DATE` | Corrected date from `14-02-2026` to `2026-02-14` | Imported (INR 5,000) |
| **Row 4** | Valentine party prep | `DUPLICATE_ROW` (Warning) | Approved As-Is | Imported (Second entry log) |
| **Row 5** | Rohan paid Aisha back | `DUPLICATE_ROW` (Warning) | Approved As-Is | Imported as Repayment (INR 5,000) |
| **Row 6** | Sunday dinner | *None* | *N/A* | Imported (INR 4,000 percentage split) |
| **Row 7** | Pizza party | `INVALID_SPLIT_TOTAL` (Blocker) | **Rejected** | Excluded from DB write |
| **Row 8** | Parasailing refund | `NEGATIVE_AMOUNT` (Warning) | Approved As-Is | Imported as negative expense |
| **Row 9** | Ambiguous date cost | `AMBIGUOUS_DATE` | Corrected date from `Mar-14` | Imported (INR 3,000) |
| **Row 10** | Dinner order Swiggy | `ZERO_AMOUNT` (Warning) | Approved As-Is | Imported as zero-cost entry |
| **Row 11** | Groceries BigBasket | `DATE_MEMBERSHIP_CONFLICT` (Blocker) | **Rejected** (Meera left group on March 29) | Excluded from DB write |
| **Row 12** | Weekend trip car hire | `AMBIGUOUS_DATE` | Corrected date | Imported |
| **Row 13** | April WiFi | `AMBIGUOUS_DATE` | Corrected date | Imported |

---

## 3. Anomaly Scan Rules Reference

1. **`AMBIGUOUS_DATE` (BLOCKING)**: Triggered when both the day and month numbers are less than or equal to 12 (e.g. `04-05-2026` could be April 5th or May 4th). Requires explicit verification.
2. **`DATE_MEMBERSHIP_CONFLICT` (BLOCKING)**: Blocks writes if a participant has already left the group according to their membership timeline.
3. **`DUPLICATE_ROW` (WARNING)**: Uses fuzzy text intersection matching and identical amount/payer checks to alert of double logging.
4. **`INVALID_SPLIT_TOTAL` (BLOCKING)**: Ensures percentage split types sum to exactly 100%.
