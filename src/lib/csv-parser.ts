export interface RawRow {
  rowNumber: number;
  date: string;
  description: string;
  paid_by: string;
  amount: string;
  currency: string;
  split_type: string;
  split_with: string;
  split_details: string;
  notes: string;
}

export function parseCSV(text: string): string[][] {
  const result: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          cell += '"';
          i++; // skip next char
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && nextChar === '\n') {
          i++;
        }
        row.push(cell.trim());
        // Only push non-empty rows
        if (row.some(val => val !== '')) {
          result.push(row);
        }
        row = [];
        cell = '';
      } else {
        cell += char;
      }
    }
  }

  if (row.length > 0 || cell !== '') {
    row.push(cell.trim());
    if (row.some(val => val !== '')) {
      result.push(row);
    }
  }

  return result;
}

export function convertToRawRows(text: string): RawRow[] {
  const lines = parseCSV(text);
  if (lines.length === 0) return [];

  const headers = lines[0].map(h => h.toLowerCase().trim());
  const rawRows: RawRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.length === 0) continue;

    // Fill missing cells with empty strings
    const rowObj: any = { rowNumber: i + 1 }; // 1-indexed for spreadsheet lines (header is row 1)
    
    headers.forEach((header, index) => {
      rowObj[header] = line[index] !== undefined ? line[index].trim() : '';
    });

    rawRows.push({
      rowNumber: rowObj.rowNumber,
      date: rowObj.date || '',
      description: rowObj.description || '',
      paid_by: rowObj.paid_by || '',
      amount: rowObj.amount || '',
      currency: rowObj.currency || '',
      split_type: rowObj.split_type || '',
      split_with: rowObj.split_with || '',
      split_details: rowObj.split_details || '',
      notes: rowObj.notes || '',
    });
  }

  return rawRows;
}
