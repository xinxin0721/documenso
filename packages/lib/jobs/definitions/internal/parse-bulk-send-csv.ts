import { parse } from 'csv-parse/sync';

export function parseBulkSendCsv(csvContent: string, recipientCount: number) {
  const rows = parse<Record<string, string>>(csvContent, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
  });

  if (rows.length === 0) {
    throw new Error('CSV file contains no data rows');
  }

  if (rows.length > 100) {
    throw new Error('Maximum 100 rows allowed per upload');
  }

  const csvHeaders = Object.keys(rows[0]);
  const requiredHeaders = Array.from(
    { length: recipientCount },
    (_, i) => `recipient_${i + 1}_email`,
  );

  const missingHeaders = requiredHeaders.filter((h) => !csvHeaders.includes(h));

  if (missingHeaders.length > 0) {
    throw new Error(`Missing required column(s): ${missingHeaders.join(', ')}`);
  }

  return rows;
}
