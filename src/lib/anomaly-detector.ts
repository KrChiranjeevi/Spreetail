import { RawRow } from './csv-parser';

export interface AnomalyReport {
  type: string;
  severity: 'BLOCKING' | 'WARNING';
  detectedIssue: string;
  suggestedAction?: string;
}

export interface DateParseResult {
  date: Date | null;
  isAmbiguous: boolean;
  rawString: string;
  error?: string;
}

// Parses dates in the CSV and flags ambiguity
export function parseCSVDate(dateStr: string): DateParseResult {
  if (!dateStr || dateStr.trim() === '') {
    return { date: null, isAmbiguous: true, rawString: dateStr, error: 'Empty date' };
  }

  const cleanStr = dateStr.trim();

  // Handle format like "Mar-14"
  if (cleanStr.match(/^[a-zA-Z]{3}-\d{1,2}$/) || cleanStr.match(/^\d{1,2}-[a-zA-Z]{3}$/)) {
    // Ambiguous year, and format is non-standard
    return { date: null, isAmbiguous: true, rawString: dateStr, error: 'Missing year and non-standard format' };
  }

  // Handle DD-MM-YYYY or MM-DD-YYYY
  const dmyMatch = cleanStr.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const val1 = parseInt(dmyMatch[1], 10);
    const val2 = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);

    // If both day and month numbers are <= 12, it is ambiguous
    const isAmbiguous = val1 <= 12 && val2 <= 12;

    // By default, we assume DD-MM-YYYY since that fits the rent entries (01-02-2026 is Feb Rent)
    const day = val1;
    const month = val2 - 1; // JS months are 0-11

    const date = new Date(Date.UTC(year, month, day));

    if (isNaN(date.getTime()) || val2 > 12 || val1 > 31) {
      return { date: null, isAmbiguous: true, rawString: dateStr, error: 'Invalid date values' };
    }

    return { date, isAmbiguous, rawString: dateStr };
  }

  // Try parsing directly
  const date = new Date(cleanStr);
  if (isNaN(date.getTime())) {
    return { date: null, isAmbiguous: true, rawString: dateStr, error: 'Unrecognized format' };
  }

  return { date, isAmbiguous: true, rawString: dateStr }; // If not in explicit DD-MM-YYYY standard format, treat as ambiguous
}

// Helper to normalize names for case-insensitive matching
export function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export interface DetectorContext {
  existingUsers: { id: string; name: string }[];
  memberships: {
    userId: string;
    userName: string;
    joinedAt: Date;
    leftAt: Date | null;
  }[];
  allRawRows: RawRow[]; // For duplicate detection
}

export function detectRowAnomalies(row: RawRow, context: DetectorContext): AnomalyReport[] {
  const anomalies: AnomalyReport[] = [];
  const { existingUsers, memberships, allRawRows } = context;

  // 1. Missing Payer Check
  const hasPayer = row.paid_by && row.paid_by.trim() !== '';
  const isRepayment = !row.split_type && row.split_with && !row.split_with.includes(';') && row.description.toLowerCase().includes('paid');
  
  if (!hasPayer) {
    anomalies.push({
      type: 'MISSING_PAYER',
      severity: 'BLOCKING',
      detectedIssue: 'The expense has no payer listed.',
      suggestedAction: 'Specify who paid for this expense.',
    });
  }

  // 2. Missing Currency Check
  if (!row.currency || row.currency.trim() === '') {
    anomalies.push({
      type: 'MISSING_CURRENCY',
      severity: 'BLOCKING',
      detectedIssue: 'No currency was specified (e.g. INR or USD).',
      suggestedAction: 'Set the currency to INR or USD.',
    });
  }

  // 3. Ambiguous Date Check
  const dateResult = parseCSVDate(row.date);
  if (dateResult.error || dateResult.isAmbiguous) {
    anomalies.push({
      type: 'AMBIGUOUS_DATE',
      severity: 'BLOCKING',
      detectedIssue: dateResult.error 
        ? `Invalid date format: "${row.date}" (${dateResult.error}).`
        : `Ambiguous date format: "${row.date}". Could be interpreted as DD-MM-YYYY or MM-DD-YYYY.`,
      suggestedAction: 'Clarify the exact date (DD-MM-YYYY).',
    });
  }

  const expenseDate = dateResult.date;

  // 4. User Alias Conflicts
  const userMap = new Map(existingUsers.map(u => [normalizeName(u.name), u.id]));
  
  if (hasPayer) {
    const normPayer = normalizeName(row.paid_by);
    if (!userMap.has(normPayer)) {
      anomalies.push({
        type: 'ALIAS_CONFLICT',
        severity: 'BLOCKING',
        detectedIssue: `Payer "${row.paid_by}" is not a recognized user in the system.`,
        suggestedAction: 'Map this alias to an existing user, or create a new user.',
      });
    }
  }

  // Check split participants aliases
  const participants = row.split_with
    ? row.split_with.split(';').map(p => p.trim()).filter(p => p !== '')
    : [];

  participants.forEach(p => {
    const normPart = normalizeName(p);
    if (!userMap.has(normPart)) {
      anomalies.push({
        type: 'ALIAS_CONFLICT',
        severity: 'BLOCKING',
        detectedIssue: `Participant "${p}" in split list is not a recognized user.`,
        suggestedAction: 'Map this alias to an existing user, or create a new user.',
      });
    }
  });

  // 5. Duplicate Check
  const parsedAmount = parseFloat((row.amount || '').replace(/,/g, ''));
  const isDuplicate = allRawRows.some(otherRow => {
    if (otherRow.rowNumber === row.rowNumber) return false;
    
    const otherAmount = parseFloat((otherRow.amount || '').replace(/,/g, ''));
    if (Math.abs(parsedAmount - otherAmount) > 0.01) return false;
    if (row.date !== otherRow.date) return false;
    if (normalizeName(row.paid_by) !== normalizeName(otherRow.paid_by)) return false;

    // Check description similarity (simple token matching)
    const w1 = row.description.toLowerCase().split(/\s+/);
    const w2 = otherRow.description.toLowerCase().split(/\s+/);
    const intersection = w1.filter(w => w2.includes(w));
    const similarity = intersection.length / Math.max(w1.length, w2.length);

    return similarity > 0.4;
  });

  if (isDuplicate) {
    anomalies.push({
      type: 'DUPLICATE_ROW',
      severity: 'WARNING',
      detectedIssue: `This row looks like a duplicate or near-duplicate of another row in this batch.`,
      suggestedAction: 'Verify if this is a double entry, and reject if it is.',
    });
  }

  // 6. Split Type and Details Validation
  const splitType = (row.split_type || '').trim().toLowerCase();
  
  if (splitType === 'percentage') {
    // Parse percentage split details: Aisha 30%; Rohan 30%; Priya 30%; Meera 20%
    if (row.split_details) {
      const parts = row.split_details.split(';').map(d => d.trim()).filter(d => d !== '');
      let sum = 0;
      parts.forEach(p => {
        const match = p.match(/%?$/);
        const numMatch = p.match(/[\d.]+/);
        if (numMatch) {
          sum += parseFloat(numMatch[0]);
        }
      });
      if (Math.abs(sum - 100) > 0.01) {
        anomalies.push({
          type: 'INVALID_SPLIT_TOTAL',
          severity: 'BLOCKING',
          detectedIssue: `Percentages in split details sum to ${sum}%, but must sum to exactly 100%.`,
          suggestedAction: 'Correct the percentage shares to sum to 100%.',
        });
      }
    } else {
      anomalies.push({
        type: 'INVALID_SPLIT_TOTAL',
        severity: 'BLOCKING',
        detectedIssue: `Split type is percentage, but split details are empty.`,
        suggestedAction: 'Define the percentage for each participant.',
      });
    }
  }

  if (splitType === 'equal' && row.split_details && row.split_details.trim() !== '') {
    anomalies.push({
      type: 'SPLIT_TYPE_DETAILS_CONFLICT',
      severity: 'WARNING',
      detectedIssue: `Split type is set to "equal", but custom shares were provided in details: "${row.split_details}".`,
      suggestedAction: 'Confirm if splits should be equal, or change the split type.',
    });
  }

  // 7. Negative and Zero Amounts
  if (!isNaN(parsedAmount)) {
    if (parsedAmount < 0) {
      anomalies.push({
        type: 'NEGATIVE_AMOUNT',
        severity: 'WARNING',
        detectedIssue: `Amount is negative (${parsedAmount}), which represents a refund or reversal.`,
        suggestedAction: 'Ensure this is intended as a refund/correction.',
      });
    } else if (parsedAmount === 0) {
      anomalies.push({
        type: 'ZERO_AMOUNT',
        severity: 'WARNING',
        detectedIssue: `Amount is zero, indicating an audit, correction, or zero-cost log.`,
        suggestedAction: 'Ensure this is intended as an audit correction row.',
      });
    }
  }

  // 8. Group Membership Date Conflict
  if (expenseDate && !isNaN(expenseDate.getTime())) {
    const memberMap = new Map(memberships.map(m => [normalizeName(m.userName), m]));
    
    participants.forEach(pName => {
      const normPartName = normalizeName(pName);
      const membership = memberMap.get(normPartName);

      if (membership) {
        // Participant is a registered member of the group
        const joined = new Date(membership.joinedAt);
        const left = membership.leftAt ? new Date(membership.leftAt) : null;

        if (expenseDate < joined) {
          anomalies.push({
            type: 'DATE_MEMBERSHIP_CONFLICT',
            severity: 'WARNING',
            detectedIssue: `Participant "${pName}" joined the group on ${joined.toLocaleDateString()}, but the expense date is ${expenseDate.toLocaleDateString()} (before joining).`,
            suggestedAction: 'Verify membership dates or participant eligibility.',
          });
        }

        if (left && expenseDate > left) {
          anomalies.push({
            type: 'DATE_MEMBERSHIP_CONFLICT',
            severity: 'BLOCKING',
            detectedIssue: `Participant "${pName}" left the group on ${left.toLocaleDateString()}, but the expense date is ${expenseDate.toLocaleDateString()} (after leaving).`,
            suggestedAction: 'Remove the participant from this expense, or approve as a one-off guest.',
          });
        }
      }
    });
  }

  return anomalies;
}

// Determines if a row is a payment/settlement
export function isRowPayment(row: RawRow): boolean {
  const desc = (row.description || '').toLowerCase();
  const splitType = (row.split_type || '').toLowerCase();
  const splitWith = row.split_with || '';

  // Classify as settlement if:
  // - split_type is empty AND split_with contains only one person (not separated by ;) AND description contains words like "paid", "sent", "repay", "repaid", "settle", "back"
  const cleanSplitWith = splitWith.trim();
  const isSingleReceiver = cleanSplitWith !== '' && !cleanSplitWith.includes(';');

  if (splitType === '' && isSingleReceiver) {
    if (
      desc.includes('paid') ||
      desc.includes('sent') ||
      desc.includes('repay') ||
      desc.includes('settle') ||
      desc.includes('back') ||
      desc.includes('transfer')
    ) {
      return true;
    }
  }
  return false;
}
