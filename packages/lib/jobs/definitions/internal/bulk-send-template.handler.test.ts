import { describe, expect, it } from 'vitest';

import { AppError, AppErrorCode } from '../../../errors/app-error';
import { parseBulkSendCsv } from './parse-bulk-send-csv';

describe('parseBulkSendCsv', () => {
  describe('BOM handling', () => {
    it('should strip UTF-8 BOM from CSV content', () => {
      // Excel and some editors prepend \uFEFF (BOM) to UTF-8 files.
      // Without stripping, the first header becomes "\uFEFFrecipient_1_email"
      // which does not match "recipient_1_email".
      const csv = '\uFEFFrecipient_1_email,recipient_1_name\nalice@example.com,Alice\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
      });
    });

    it('should parse correctly when BOM is absent', () => {
      const csv = 'recipient_1_email,recipient_1_name\nbob@example.com,Bob\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'bob@example.com',
        recipient_1_name: 'Bob',
      });
    });
  });

  describe('header whitespace trimming', () => {
    it('should trim leading and trailing spaces from headers', () => {
      const csv = ' recipient_1_email , recipient_1_name \nalice@example.com,Alice\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
      });
    });

    it('should trim tabs from headers', () => {
      const csv = '\trecipient_1_email\t,\trecipient_1_name\t\nalice@example.com,Alice\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
      });
    });

    it('should trim whitespace from cell values', () => {
      const csv = 'recipient_1_email,recipient_1_name\n alice@example.com , Alice \n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
      });
    });

    it('should handle BOM combined with header whitespace', () => {
      const csv = '\uFEFF recipient_1_email , recipient_1_name \nalice@example.com,Alice\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
      });
    });
  });

  describe('empty row filtering', () => {
    it('should filter out trailing rows where all cells are empty', () => {
      // Trailing blank lines that still contain delimiters produce rows
      // with all-empty values. These should not count toward the row limit.
      const csv = 'recipient_1_email,recipient_1_name\nalice@example.com,Alice\n,\n,\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
      });
    });

    it('should not count empty rows toward the 100-row limit', () => {
      // Build a CSV with 95 data rows + 10 empty trailing rows.
      // Without filtering, csv-parse would return 105 rows and reject the upload.
      const header = 'recipient_1_email,recipient_1_name';
      const dataRows = Array.from({ length: 95 }, (_, i) => `user${i}@test.com,User${i}`);
      const emptyRows = Array.from({ length: 10 }, () => ',');
      const csv = [header, ...dataRows, ...emptyRows].join('\n') + '\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(95);
    });

    it('should throw when CSV has only headers and empty rows', () => {
      const csv = 'recipient_1_email,recipient_1_name\n,\n,\n';

      expect(() => parseBulkSendCsv(csv, ['recipient_1_email'])).toThrow(AppError);

      try {
        parseBulkSendCsv(csv, ['recipient_1_email']);
        expect.unreachable('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe(AppErrorCode.INVALID_REQUEST);
      }
    });
  });

  describe('100-row limit', () => {
    it('should accept exactly 100 data rows', () => {
      const header = 'recipient_1_email,recipient_1_name';
      const dataRows = Array.from({ length: 100 }, (_, i) => `user${i}@test.com,User${i}`);
      const csv = [header, ...dataRows].join('\n') + '\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(100);
    });

    it('should reject 101 data rows with LIMIT_EXCEEDED', () => {
      const header = 'recipient_1_email,recipient_1_name';
      const dataRows = Array.from({ length: 101 }, (_, i) => `user${i}@test.com,User${i}`);
      const csv = [header, ...dataRows].join('\n') + '\n';

      expect(() => parseBulkSendCsv(csv, ['recipient_1_email'])).toThrow(AppError);

      try {
        parseBulkSendCsv(csv, ['recipient_1_email']);
        expect.unreachable('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe(AppErrorCode.LIMIT_EXCEEDED);
      }
    });
  });

  describe('missing required columns', () => {
    it('should throw INVALID_REQUEST when required email column is missing', () => {
      const csv = 'recipient_1_name\nAlice\n';

      expect(() => parseBulkSendCsv(csv, ['recipient_1_email'])).toThrow(AppError);

      try {
        parseBulkSendCsv(csv, ['recipient_1_email']);
        expect.unreachable('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe(AppErrorCode.INVALID_REQUEST);
        expect((err as AppError).userMessage).toContain('recipient_1_email');
      }
    });

    it('should throw when one of multiple required columns is missing', () => {
      const csv = 'recipient_1_email,recipient_1_name\nalice@example.com,Alice\n';

      // Template expects 2 recipients but CSV only has column for recipient 1.
      expect(() =>
        parseBulkSendCsv(csv, ['recipient_1_email', 'recipient_2_email']),
      ).toThrow(AppError);

      try {
        parseBulkSendCsv(csv, ['recipient_1_email', 'recipient_2_email']);
        expect.unreachable('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe(AppErrorCode.INVALID_REQUEST);
        expect((err as AppError).userMessage).toContain('recipient_2_email');
      }
    });

    it('should throw when BOM causes first header to mismatch and no stripping is applied', () => {
      // This test documents the original bug: without BOM stripping,
      // the first header would be "\uFEFFrecipient_1_email" and fail matching.
      // With our fix, this should now succeed.
      const csv = '\uFEFFrecipient_1_email,recipient_1_name\nalice@example.com,Alice\n';

      // Should NOT throw - BOM is stripped before header matching.
      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);
      expect(rows).toHaveLength(1);
    });
  });

  describe('normal parsing', () => {
    it('should parse multi-recipient CSV correctly', () => {
      const csv = [
        'recipient_1_email,recipient_1_name,recipient_2_email,recipient_2_name',
        'alice@example.com,Alice,bob@example.com,Bob',
        'carol@example.com,Carol,dave@example.com,Dave',
      ].join('\n');

      const rows = parseBulkSendCsv(csv, ['recipient_1_email', 'recipient_2_email']);

      expect(rows).toHaveLength(2);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
        recipient_2_email: 'bob@example.com',
        recipient_2_name: 'Bob',
      });
      expect(rows[1]).toEqual({
        recipient_1_email: 'carol@example.com',
        recipient_1_name: 'Carol',
        recipient_2_email: 'dave@example.com',
        recipient_2_name: 'Dave',
      });
    });

    it('should handle quoted fields with commas', () => {
      const csv = 'recipient_1_email,recipient_1_name\nalice@example.com,"Smith, Alice"\n';

      const rows = parseBulkSendCsv(csv, ['recipient_1_email']);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Smith, Alice',
      });
    });
  });
});
