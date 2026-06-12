import { NEXT_PUBLIC_WEBAPP_URL } from '@documenso/lib/constants/app';
import { prisma } from '@documenso/prisma';
import { seedBlankDocument } from '@documenso/prisma/seed/documents';
import { seedUser } from '@documenso/prisma/seed/users';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { EnvelopeType } from '@prisma/client';

import { apiSignin } from '../../fixtures/authentication';

const WEBAPP_BASE_URL = NEXT_PUBLIC_WEBAPP_URL();

test.describe.configure({
  mode: 'parallel',
});

const trpcBulkMove = async (
  page: Page,
  teamId: number,
  input: { envelopeIds: string[]; envelopeType: EnvelopeType; folderId: string | null },
) => {
  const res = await page.context().request.post(`${WEBAPP_BASE_URL}/api/trpc/envelope.bulk.move`, {
    headers: {
      'content-type': 'application/json',
      'x-team-id': String(teamId),
    },
    data: { json: input },
  });

  const body = await res.json();

  return {
    res,
    data: res.ok() ? (body.result.data.json as { movedCount: number; failedIds: string[] }) : null,
  };
};

test.describe('Envelope Bulk Move', () => {
  test('should move all envelopes when all IDs are valid', async ({ page }) => {
    const { user, team } = await seedUser();
    const doc1 = await seedBlankDocument(user, team.id);
    const doc2 = await seedBlankDocument(user, team.id);

    await apiSignin({ page, email: user.email });

    const { res, data } = await trpcBulkMove(page, team.id, {
      envelopeIds: [doc1.id, doc2.id],
      envelopeType: EnvelopeType.DOCUMENT,
      folderId: null,
    });

    expect(res.ok()).toBeTruthy();
    expect(data).not.toBeNull();
    expect(data!.movedCount).toBe(2);
    expect(data!.failedIds).toEqual([]);

    // Verify database state
    const doc1InDb = await prisma.envelope.findFirst({ where: { id: doc1.id } });
    expect(doc1InDb).not.toBeNull();
    expect(doc1InDb!.folderId).toBeNull();

    const doc2InDb = await prisma.envelope.findFirst({ where: { id: doc2.id } });
    expect(doc2InDb).not.toBeNull();
    expect(doc2InDb!.folderId).toBeNull();
  });

  test('should return failed IDs when some envelope IDs do not exist', async ({ page }) => {
    const { user, team } = await seedUser();
    const doc = await seedBlankDocument(user, team.id);
    const nonExistentId = 'envelope_nonexistent_00';

    await apiSignin({ page, email: user.email });

    const { res, data } = await trpcBulkMove(page, team.id, {
      envelopeIds: [doc.id, nonExistentId],
      envelopeType: EnvelopeType.DOCUMENT,
      folderId: null,
    });

    expect(res.ok()).toBeTruthy();
    expect(data).not.toBeNull();
    expect(data!.movedCount).toBe(1);
    expect(data!.failedIds).toEqual([nonExistentId]);

    // Verify the valid document was still moved (to root)
    const docInDb = await prisma.envelope.findFirst({ where: { id: doc.id } });
    expect(docInDb).not.toBeNull();
    expect(docInDb!.folderId).toBeNull();
  });
});
