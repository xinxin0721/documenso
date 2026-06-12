import { parse } from 'csv-parse/sync';

import { AppError, AppErrorCode } from '../../../errors/app-error';

/**
 * Parse and validate bulk-send CSV content.
 *
 * - Strips a leading UTF-8 BOM so the first header is not silently prefixed
 *   with `\uFEFF`, which would cause header-matching to fail.
 * - Trims whitespace around headers and cell values via csv-parse's `trim`
 *   option, so `" recipient_1_email "` matches `recipient_1_email`.
 * - Filters out rows where every cell is empty so trailing blank lines in the
 *   CSV do not count towards the 100-row limit.
 * - Throws `AppError(INVALID_REQUEST)` when a required email column is missing,
 *   giving the user a clear, actionable error instead of a generic failure.
 */
export function parseBulkSendCsv(
  csvContent: string,
  requiredHeaders: string[],
): Record<string, string>[] {
  // Strip UTF-8 BOM (\uFEFF) that some editors (notably Excel) prepend.
  const cleaned = csvContent.replace(/^\uFEFF/, '');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let rows: Record<string, any>[] = parse<any>(cleaned, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });

  // Filter out rows where every value is empty (e.g. trailing blank lines that
  // csv-parse still parsed because they contained delimiter characters).
  rows = rows.filter((row) => Object.values(row).some((v) => v !== '' && v != null));

  if (rows.length === 0) {
    throw new AppError(AppErrorCode.INVALID_REQUEST, {
      message: 'CSV file contains no data rows',
      userMessage: 'CSV file contains no data rows. Please provide at least one row of recipient data.',
    });
  }

  if (rows.length > 100) {
    throw new AppError(AppErrorCode.LIMIT_EXCEEDED, {
      message: 'Maximum 100 data rows allowed per upload',
      userMessage: 'Maximum 100 data rows allowed per upload. Please split your data into smaller batches.',
    });
  }

  const csvHeaders = Object.keys(rows[0]);

  for (const header of requiredHeaders) {
    if (!csvHeaders.includes(header)) {
      throw new AppError(AppErrorCode.INVALID_REQUEST, {
        message: `Missing required column: ${header}`,
        userMessage: `Missing required column: "${header}". Please ensure your CSV includes all required email columns.`,
      });
    }
  }

  return rows;
}
