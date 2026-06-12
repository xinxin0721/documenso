import { NEXT_PUBLIC_WEBAPP_URL } from '@documenso/lib/constants/app';
import { DocumentVisibility, TeamMemberRole } from '@documenso/prisma/client';
import { seedBlankDocument } from '@documenso/prisma/seed/documents';
import { seedBlankFolder } from '@documenso/prisma/seed/folders';
import { seedTeam, seedTeamMember } from '@documenso/prisma/seed/teams';
import { seedBlankTemplate } from '@documenso/prisma/seed/templates';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

import { apiSignin, apiSignout } from '../../fixtures/authentication';

const WEBAPP_BASE_URL = NEXT_PUBLIC_WEBAPP_URL();

test.describe.configure({
  mode: 'parallel',
});

type FolderCount = {
  documents: number;
  templates: number;
  subfolders: number;
};

const trpcGetFolders = async (page: Page, teamId: number, parentId?: string | null) => {
  const inputParam = encodeURIComponent(
    JSON.stringify({ json: { parentId: parentId ?? null } }),
  );
  const url = `${WEBAPP_BASE_URL}/api/trpc/folder.getFolders?input=${inputParam}`;

  const res = await page.context().request.get(url, {
    headers: { 'x-team-id': String(teamId) },
  });

  if (!res.ok()) {
    return { res, folders: null };
  }

  const body = await res.json();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const folders = body.result.data.json.folders as Array<{
    id: string;
    name: string;
    _count: FolderCount;
  }>;

  return { res, folders };
};

// ─── Folder Count Visibility ────────────────────────────────────────────────

test.describe('Folder Counts - Visibility', () => {
  test('should respect document visibility per role in folder documentCount', async ({ page }) => {
    const { team, owner } = await seedTeam();

    const memberUser = await seedTeamMember({ teamId: team.id, role: TeamMemberRole.MEMBER });
    const managerUser = await seedTeamMember({ teamId: team.id, role: TeamMemberRole.MANAGER });
    const adminUser = await seedTeamMember({ teamId: team.id, role: TeamMemberRole.ADMIN });

    const folder = await seedBlankFolder(owner, team.id, {
      createFolderOptions: {
        name: 'Count Test Folder',
        visibility: DocumentVisibility.EVERYONE,
      },
    });

    // Create documents with different visibility levels inside the folder.
    await seedBlankDocument(owner, team.id, {
      createDocumentOptions: {
        folderId: folder.id,
        visibility: DocumentVisibility.EVERYONE,
        title: 'Everyone Doc',
      },
    });

    await seedBlankDocument(owner, team.id, {
      createDocumentOptions: {
        folderId: folder.id,
        visibility: DocumentVisibility.MANAGER_AND_ABOVE,
        title: 'Manager Doc',
      },
    });

    await seedBlankDocument(owner, team.id, {
      createDocumentOptions: {
        folderId: folder.id,
        visibility: DocumentVisibility.ADMIN,
        title: 'Admin Doc',
      },
    });

    const testCases = [
      { user: memberUser, expectedDocuments: 1, role: 'MEMBER' },
      { user: managerUser, expectedDocuments: 2, role: 'MANAGER' },
      { user: adminUser, expectedDocuments: 3, role: 'ADMIN' },
    ];

    for (const { user, expectedDocuments, role } of testCases) {
      await apiSignin({ page, email: user.email });

      const { folders } = await trpcGetFolders(page, team.id);

      expect(folders, `${role} should see folders`).not.toBeNull();

      const target = folders!.find((f) => f.name === 'Count Test Folder');

      expect(target, `${role} should see the folder`).toBeDefined();
      expect(target!._count.documents, `${role} documentCount`).toBe(expectedDocuments);

      await apiSignout({ page });
    }
  });

  test('should respect template visibility per role in folder templateCount', async ({ page }) => {
    const { team, owner } = await seedTeam();

    const memberUser = await seedTeamMember({ teamId: team.id, role: TeamMemberRole.MEMBER });
    const managerUser = await seedTeamMember({ teamId: team.id, role: TeamMemberRole.MANAGER });
    const adminUser = await seedTeamMember({ teamId: team.id, role: TeamMemberRole.ADMIN });

    const folder = await seedBlankFolder(owner, team.id, {
      createFolderOptions: {
        name: 'Template Count Folder',
        visibility: DocumentVisibility.EVERYONE,
        type: 'TEMPLATE',
      },
    });

    await seedBlankTemplate(owner, team.id, {
      createTemplateOptions: {
        folderId: folder.id,
        visibility: DocumentVisibility.EVERYONE,
        title: 'Everyone Template',
      },
    });

    await seedBlankTemplate(owner, team.id, {
      createTemplateOptions: {
        folderId: folder.id,
        visibility: DocumentVisibility.MANAGER_AND_ABOVE,
        title: 'Manager Template',
      },
    });

    await seedBlankTemplate(owner, team.id, {
      createTemplateOptions: {
        folderId: folder.id,
        visibility: DocumentVisibility.ADMIN,
        title: 'Admin Template',
      },
    });

    const testCases = [
      { user: memberUser, expectedTemplates: 1, role: 'MEMBER' },
      { user: managerUser, expectedTemplates: 2, role: 'MANAGER' },
      { user: adminUser, expectedTemplates: 3, role: 'ADMIN' },
    ];

    for (const { user, expectedTemplates, role } of testCases) {
      await apiSignin({ page, email: user.email });

      const { folders } = await trpcGetFolders(page, team.id);

      expect(folders, `${role} should see folders`).not.toBeNull();

      const target = folders!.find((f) => f.name === 'Template Count Folder');

      expect(target, `${role} should see the folder`).toBeDefined();
      expect(target!._count.templates, `${role} templateCount`).toBe(expectedTemplates);

      await apiSignout({ page });
    }
  });

  test('should let owner always see their own documents in count regardless of visibility', async ({
    page,
  }) => {
    const { team, owner } = await seedTeam();

    const memberUser = await seedTeamMember({ teamId: team.id, role: TeamMemberRole.MEMBER });

    const folder = await seedBlankFolder(owner, team.id, {
      createFolderOptions: {
        name: 'Owner Bypass Folder',
        visibility: DocumentVisibility.EVERYONE,
      },
    });

    // Member creates an ADMIN-visibility document — only they (as owner) and admins should count it.
    await seedBlankDocument(memberUser, team.id, {
      createDocumentOptions: {
        folderId: folder.id,
        visibility: DocumentVisibility.ADMIN,
        title: 'Member Own Admin Doc',
      },
    });

    // Owner creates an EVERYONE-visibility document.
    await seedBlankDocument(owner, team.id, {
      createDocumentOptions: {
        folderId: folder.id,
        visibility: DocumentVisibility.EVERYONE,
        title: 'Owner Everyone Doc',
      },
    });

    // Member should see: 1 EVERYONE doc + 1 own ADMIN doc = 2
    await apiSignin({ page, email: memberUser.email });

    const { folders: memberFolders } = await trpcGetFolders(page, team.id);
    const memberTarget = memberFolders!.find((f) => f.name === 'Owner Bypass Folder');

    expect(memberTarget!._count.documents).toBe(2);

    await apiSignout({ page });

    // Owner (ADMIN role) should see all: 2
    await apiSignin({ page, email: owner.email });

    const { folders: ownerFolders } = await trpcGetFolders(page, team.id);
    const ownerTarget = ownerFolders!.find((f) => f.name === 'Owner Bypass Folder');

    expect(ownerTarget!._count.documents).toBe(2);

    await apiSignout({ page });
  });
});
