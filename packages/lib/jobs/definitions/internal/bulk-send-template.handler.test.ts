import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@documenso/email/templates/bulk-send-complete', () => ({
  BulkSendCompleteEmail: vi.fn(),
}));

vi.mock('@documenso/lib/server-only/document/send-document', () => ({
  sendDocument: vi.fn(),
}));

vi.mock('@documenso/lib/server-only/template/create-document-from-template', () => ({
  createDocumentFromTemplate: vi.fn().mockResolvedValue({ id: 1 }),
}));

const mockGetTemplateById = vi.fn().mockResolvedValue({
  id: 1,
  title: 'Test Template',
  recipients: [
    { id: 1, email: 'r@test.com', name: 'R', role: 'SIGNER', signingOrder: null },
  ],
});

vi.mock('@documenso/lib/server-only/template/get-template-by-id', () => ({
  getTemplateById: mockGetTemplateById,
}));

vi.mock('@documenso/lib/utils/zod', async () => {
  const { z } = await import('zod');
  return { zEmail: () => z.string().email() };
});

vi.mock('@documenso/prisma', () => ({
  prisma: {
    user: {
      findFirstOrThrow: vi.fn().mockResolvedValue({ email: 'u@test.com', name: 'U' }),
    },
  },
}));

vi.mock('@lingui/macro', () => ({
  msg: (strings: TemplateStringsArray, ...values: unknown[]) => String.raw({ raw: strings }, ...values),
}));

vi.mock('../../../client-only/providers/i18n-server', () => ({
  getI18nInstance: vi.fn().mockResolvedValue({ _: (s: string) => s }),
}));

vi.mock('../../../constants/app', () => ({
  NEXT_PUBLIC_WEBAPP_URL: () => 'http://localhost',
}));

vi.mock('../../../server-only/email/get-email-context', () => ({
  getEmailContext: vi.fn().mockResolvedValue({
    branding: {},
    emailLanguage: 'en',
    senderEmail: 'test@test.com',
    emailTransport: { sendMail: vi.fn().mockResolvedValue(undefined) },
  }),
}));

vi.mock('../../../utils/render-email-with-i18n', () => ({
  renderEmailWithI18N: vi.fn().mockResolvedValue('<html></html>'),
}));

import type { TBulkSendTemplateJobDefinition } from './bulk-send-template';
import { run } from './bulk-send-template.handler';

function makePayload(csvContent: string): TBulkSendTemplateJobDefinition {
  return {
    userId: 1,
    teamId: 1,
    templateId: 1,
    csvContent,
    sendImmediately: false,
    requestMetadata: {},
  };
}

const mockIo = {
  runTask: vi.fn((_name: string, fn: () => Promise<unknown>) => fn()),
};

describe('bulk-send-template handler - empty CSV rejection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTemplateById.mockResolvedValue({
      id: 1,
      title: 'Test Template',
      recipients: [
        { id: 1, email: 'r@test.com', name: 'R', role: 'SIGNER', signingOrder: null },
      ],
    });
  });

  it('rejects CSV with only headers (no data rows)', async () => {
    const csv = 'recipient_1_email,recipient_1_name\n';

    await expect(run({ payload: makePayload(csv), io: mockIo })).rejects.toThrow(
      'at least one row of data',
    );
  });

  it('rejects CSV with only empty lines', async () => {
    const csv = '\n\n\n';

    await expect(run({ payload: makePayload(csv), io: mockIo })).rejects.toThrow(
      'at least one row of data',
    );
  });

  it('accepts CSV with one valid data row', async () => {
    const csv = 'recipient_1_email,recipient_1_name\ntest@example.com,Test User';

    // Should not throw the empty-data error; it proceeds to process the row.
    await expect(run({ payload: makePayload(csv), io: mockIo })).resolves.not.toThrow();
  });
});
