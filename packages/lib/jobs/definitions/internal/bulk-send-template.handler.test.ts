import { describe, expect, it } from 'vitest';

import { parseBulkSendCsv } from './parse-bulk-send-csv';

describe('parseBulkSendCsv', () => {
  describe('normal CSV', () => {
    it('parses a single-recipient CSV', () => {
      const csv = [
        'recipient_1_email,recipient_1_name',
        'alice@example.com,Alice',
      ].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows).toEqual([
        { recipient_1_email: 'alice@example.com', recipient_1_name: 'Alice' },
      ]);
    });

    it('parses a multi-recipient CSV', () => {
      const csv = [
        'recipient_1_email,recipient_1_name,recipient_2_email,recipient_2_name',
        'alice@example.com,Alice,bob@example.com,Bob',
      ].join('\n');

      const rows = parseBulkSendCsv(csv, 2);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
        recipient_2_email: 'bob@example.com',
        recipient_2_name: 'Bob',
      });
    });
  });

  describe('UTF-8 BOM', () => {
    it('strips BOM and parses headers correctly', () => {
      const csv = '\uFEFF' + ['recipient_1_email,recipient_1_name', 'a@b.com,A'].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows).toEqual([{ recipient_1_email: 'a@b.com', recipient_1_name: 'A' }]);
    });
  });

  describe('header whitespace', () => {
    it('trims leading and trailing spaces from headers', () => {
      const csv = [
        '  recipient_1_email , recipient_1_name  ',
        'a@b.com,A',
      ].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows[0]).toHaveProperty('recipient_1_email', 'a@b.com');
      expect(rows[0]).toHaveProperty('recipient_1_name', 'A');
    });

    it('handles BOM combined with header whitespace', () => {
      const csv =
        '\uFEFF' + ['  recipient_1_email , recipient_1_name ', 'a@b.com,A'].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows[0]).toHaveProperty('recipient_1_email', 'a@b.com');
    });
  });

  describe('empty lines', () => {
    it('ignores trailing empty lines', () => {
      const csv = [
        'recipient_1_email,recipient_1_name',
        'a@b.com,A',
        '',
        '',
        '',
      ].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows).toHaveLength(1);
    });

    it('ignores empty lines between data rows', () => {
      const csv = [
        'recipient_1_email,recipient_1_name',
        'a@b.com,A',
        '',
        'b@c.com,B',
      ].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows).toHaveLength(2);
    });
  });

  describe('value trimming', () => {
    it('trims whitespace from field values', () => {
      const csv = [
        'recipient_1_email,recipient_1_name',
        '  alice@example.com  ,  Alice  ',
      ].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows[0]).toEqual({
        recipient_1_email: 'alice@example.com',
        recipient_1_name: 'Alice',
      });
    });
  });

  describe('missing required columns', () => {
    it('throws when required email column is missing', () => {
      const csv = ['recipient_1_name', 'Alice'].join('\n');

      expect(() => parseBulkSendCsv(csv, 1)).toThrow('Missing required column(s): recipient_1_email');
    });

    it('reports all missing email columns at once', () => {
      const csv = ['some_column', 'value'].join('\n');

      expect(() => parseBulkSendCsv(csv, 2)).toThrow(
        'Missing required column(s): recipient_1_email, recipient_2_email',
      );
    });
  });

  describe('empty CSV (header only)', () => {
    it('throws when CSV has only a header row', () => {
      const csv = 'recipient_1_email,recipient_1_name\n';

      expect(() => parseBulkSendCsv(csv, 1)).toThrow('CSV file contains no data rows');
    });

    it('throws for a completely empty string', () => {
      expect(() => parseBulkSendCsv('', 1)).toThrow('CSV file contains no data rows');
    });
  });

  describe('row limit', () => {
    it('accepts exactly 100 rows', () => {
      const header = 'recipient_1_email,recipient_1_name';
      const dataRows = Array.from({ length: 100 }, (_, i) => `user${i}@example.com,User ${i}`);
      const csv = [header, ...dataRows].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows).toHaveLength(100);
    });

    it('throws when more than 100 data rows', () => {
      const header = 'recipient_1_email,recipient_1_name';
      const dataRows = Array.from({ length: 101 }, (_, i) => `user${i}@example.com,User ${i}`);
      const csv = [header, ...dataRows].join('\n');

      expect(() => parseBulkSendCsv(csv, 1)).toThrow('Maximum 100 rows allowed per upload');
    });

    it('does not count empty lines toward the 100-row limit', () => {
      const header = 'recipient_1_email,recipient_1_name';
      const dataRows = Array.from({ length: 100 }, (_, i) => `user${i}@example.com,User ${i}`);
      // Sprinkle empty lines throughout
      const csv = [header, '', ...dataRows.slice(0, 50), '', '', ...dataRows.slice(50), '', ''].join('\n');

      const rows = parseBulkSendCsv(csv, 1);

      expect(rows).toHaveLength(100);
    });
  });
});
