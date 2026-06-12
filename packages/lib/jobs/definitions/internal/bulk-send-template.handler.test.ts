import { describe, expect, it, vi } from 'vitest';

vi.mock('@documenso/lib/server-only/template/get-template-by-id', () => ({
  getTemplateById: vi.fn().mockResolvedValue({
    id: 1,
    title: 'Test Template',
    recipients: [
      { id: 1, email: 'placeholder@test.com', name: 'Test', role: 'SIGNER', signingOrder: 0 },
    ],
  }),
}));

const { run } = await import('./bulk-send-template.handler');

const mockIo = {
  runTask: vi.fn().mockResolvedValue({}),
} as any;

describe('bulk-send-template CSV validation', () => {
  const basePayload = {
    userId: 1,
    teamId: 1,
    templateId: 1,
    sendImmediately: false,
  };

  it('should reject CSV with only headers (no data rows)', async () => {
    const csvContent = 'recipient_1_email,recipient_1_name\n';

    await expect(
      run({ payload: { ...basePayload, csvContent }, io: mockIo }),
    ).rejects.toThrow('至少一行数据');
  });

  it('should reject CSV with only empty rows', async () => {
    const csvContent = 'recipient_1_email,recipient_1_name\n\n\n\n';

    await expect(
      run({ payload: { ...basePayload, csvContent }, io: mockIo }),
    ).rejects.toThrow('至少一行数据');
  });

  it('should not throw empty-data error for CSV with one valid data row', async () => {
    const csvContent = 'recipient_1_email,recipient_1_name\nuser@example.com,User\n';

    try {
      await run({ payload: { ...basePayload, csvContent }, io: mockIo });
    } catch (error) {
      // It may fail for other reasons (DB, etc.), but must NOT be the empty-data error
      expect((error as Error).message).not.toContain('至少一行数据');
    }
  });
});
