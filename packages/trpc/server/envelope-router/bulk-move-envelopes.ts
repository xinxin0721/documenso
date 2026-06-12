import { TEAM_DOCUMENT_VISIBILITY_MAP } from '@documenso/lib/constants/teams';
import { AppError, AppErrorCode } from '@documenso/lib/errors/app-error';
import { getMultipleEnvelopeWhereInput } from '@documenso/lib/server-only/envelope/get-envelopes-by-ids';
import { buildTeamWhereQuery } from '@documenso/lib/utils/teams';
import { prisma } from '@documenso/prisma';

import { authenticatedProcedure } from '../trpc';
import { ZBulkMoveEnvelopesRequestSchema, ZBulkMoveEnvelopesResponseSchema } from './bulk-move-envelopes.types';

export const bulkMoveEnvelopesRoute = authenticatedProcedure
  // .meta(bulkMoveEnvelopesMeta)
  .input(ZBulkMoveEnvelopesRequestSchema)
  .output(ZBulkMoveEnvelopesResponseSchema)
  .mutation(async ({ input, ctx }) => {
    const { teamId, user } = ctx;
    const { envelopeIds, envelopeType, folderId } = input;

    ctx.logger.info({
      input: {
        envelopeIds,
        envelopeType,
        folderId,
      },
    });

    // Build the where input for the update query.
    const { envelopeWhereInput, team } = await getMultipleEnvelopeWhereInput({
      ids: {
        type: 'envelopeId',
        ids: envelopeIds,
      },
      userId: user.id,
      teamId,
      type: envelopeType,
    });

    // Validate folder access if moving to a folder (not root).
    if (folderId) {
      const folder = await prisma.folder.findFirst({
        where: {
          id: folderId,
          team: buildTeamWhereQuery({
            teamId,
            userId: user.id,
          }),
          type: envelopeType,
          visibility: {
            in: TEAM_DOCUMENT_VISIBILITY_MAP[team.currentTeamRole],
          },
        },
      });

      if (!folder) {
        throw new AppError(AppErrorCode.NOT_FOUND, {
          message: 'Folder not found or access denied',
        });
      }
    }

    // Find the envelopes the user has access to (scoped by type and access control).
    const accessibleEnvelopes = await prisma.envelope.findMany({
      where: envelopeWhereInput,
      select: { id: true },
    });

    const accessibleIds = new Set(accessibleEnvelopes.map((e) => e.id));

    // Identify IDs that were not found or not accessible before updating.
    const unattemptedIds = envelopeIds.filter((id) => !accessibleIds.has(id));

    if (accessibleEnvelopes.length === 0) {
      return {
        movedCount: 0,
        failedIds: [...envelopeIds],
      };
    }

    // Update only the accessible envelopes.
    const result = await prisma.envelope.updateMany({
      where: envelopeWhereInput,
      data: {
        folderId: folderId,
      },
    });

    return {
      movedCount: result.count,
      failedIds: unattemptedIds,
    };
  });
