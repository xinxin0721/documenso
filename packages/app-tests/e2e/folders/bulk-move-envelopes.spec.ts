import { seedBlankDocument, seedTeamDocuments } from '@documenso/prisma/seed/documents';
import { seedBlankFolder } from '@documenso/prisma/seed/folders';
import { expect, test } from '@playwright/test';

import { apiSignin } from '../fixtures/authentication';

test.describe.configure({ mode: 'parallel' });

test('[TEAMS]: bulk move documents from subfolder to sibling folder', async ({ page }) => {
  const { team, teamOwner } = await seedTeamDocuments();

  const folderA = await seedBlankFolder(teamOwner, team.id, {
    createFolderOptions: {
      name: 'Folder A',
      teamId: team.id,
    },
  });

  const folderB = await seedBlankFolder(teamOwner, team.id, {
    createFolderOptions: {
      name: 'Folder B',
      teamId: team.id,
    },
  });

  await seedBlankDocument(teamOwner, team.id, {
    createDocumentOptions: {
      title: '[TEST] Doc In Folder A',
      folderId: folderA.id,
      teamId: team.id,
    },
  });

  await apiSignin({
    page,
    email: teamOwner.email,
    redirectPath: `/t/${team.url}/documents/f/${folderA.id}`,
  });

  await expect(page.getByText('[TEST] Doc In Folder A')).toBeVisible();

  // Select the document via checkbox.
  await page.getByRole('checkbox', { name: 'Select row' }).click();

  // Click "Move to Folder" in the bulk action bar.
  await page.getByRole('button', { name: 'Move to Folder' }).click();

  // The dialog should show sibling folder B.
  await expect(page.getByRole('button', { name: 'Folder B' })).toBeVisible();

  // Current folder A should be disabled.
  await expect(page.getByRole('button', { name: 'Folder A' })).toBeDisabled();

  // Select Folder B and move.
  await page.getByRole('button', { name: 'Folder B' }).click();
  await page.getByRole('button', { name: 'Move' }).click();

  await page.waitForTimeout(1000);

  // Document should no longer be in Folder A.
  await page.goto(`/t/${team.url}/documents/f/${folderA.id}`);
  await expect(page.getByText('[TEST] Doc In Folder A')).not.toBeVisible();

  // Document should now be in Folder B.
  await page.goto(`/t/${team.url}/documents/f/${folderB.id}`);
  await expect(page.getByText('[TEST] Doc In Folder A')).toBeVisible();
});

test('[TEAMS]: bulk move documents from subfolder to root', async ({ page }) => {
  const { team, teamOwner } = await seedTeamDocuments();

  const folder = await seedBlankFolder(teamOwner, team.id, {
    createFolderOptions: {
      name: 'Nested Folder',
      teamId: team.id,
    },
  });

  await seedBlankDocument(teamOwner, team.id, {
    createDocumentOptions: {
      title: '[TEST] Doc To Move Home',
      folderId: folder.id,
      teamId: team.id,
    },
  });

  await apiSignin({
    page,
    email: teamOwner.email,
    redirectPath: `/t/${team.url}/documents/f/${folder.id}`,
  });

  await expect(page.getByText('[TEST] Doc To Move Home')).toBeVisible();

  // Select and bulk move.
  await page.getByRole('checkbox', { name: 'Select row' }).click();
  await page.getByRole('button', { name: 'Move to Folder' }).click();

  // Click Home to move to root.
  await page.getByRole('button', { name: 'Home (No Folder)' }).click();
  await page.getByRole('button', { name: 'Move' }).click();

  await page.waitForTimeout(1000);

  // Document should no longer be in the folder.
  await page.goto(`/t/${team.url}/documents/f/${folder.id}`);
  await expect(page.getByText('[TEST] Doc To Move Home')).not.toBeVisible();

  // Document should be at root level.
  await page.goto(`/t/${team.url}/documents`);
  await expect(page.getByText('[TEST] Doc To Move Home')).toBeVisible();
});

test('[TEAMS]: bulk move dialog shows all team folders when inside a subfolder', async ({ page }) => {
  const { team, teamOwner } = await seedTeamDocuments();

  const parentFolder = await seedBlankFolder(teamOwner, team.id, {
    createFolderOptions: {
      name: 'Parent Folder',
      teamId: team.id,
    },
  });

  const childFolder = await seedBlankFolder(teamOwner, team.id, {
    createFolderOptions: {
      name: 'Child Folder',
      parentId: parentFolder.id,
      teamId: team.id,
    },
  });

  const siblingFolder = await seedBlankFolder(teamOwner, team.id, {
    createFolderOptions: {
      name: 'Sibling Folder',
      teamId: team.id,
    },
  });

  await seedBlankDocument(teamOwner, team.id, {
    createDocumentOptions: {
      title: '[TEST] Nested Doc',
      folderId: childFolder.id,
      teamId: team.id,
    },
  });

  await apiSignin({
    page,
    email: teamOwner.email,
    redirectPath: `/t/${team.url}/documents/f/${childFolder.id}`,
  });

  await expect(page.getByText('[TEST] Nested Doc')).toBeVisible();

  // Select and open bulk move dialog.
  await page.getByRole('checkbox', { name: 'Select row' }).click();
  await page.getByRole('button', { name: 'Move to Folder' }).click();

  // Should see parent folder and sibling folder (all team folders).
  await expect(page.getByRole('button', { name: 'Parent Folder' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sibling Folder' })).toBeVisible();

  // Current folder should be disabled.
  await expect(page.getByRole('button', { name: 'Child Folder' })).toBeDisabled();

  // Home button should be enabled (we are in a subfolder).
  await expect(page.getByRole('button', { name: 'Home (No Folder)' })).toBeEnabled();

  // Move to sibling folder.
  await page.getByRole('button', { name: 'Sibling Folder' }).click();
  await page.getByRole('button', { name: 'Move' }).click();

  await page.waitForTimeout(1000);

  // Document should now be in sibling folder.
  await page.goto(`/t/${team.url}/documents/f/${siblingFolder.id}`);
  await expect(page.getByText('[TEST] Nested Doc')).toBeVisible();
});
