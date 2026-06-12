import { buildTeamWhereQuery } from '@documenso/lib/utils/teams';
import { prisma } from '@documenso/prisma';
import { EnvelopeType, Prisma } from '@prisma/client';

export type GetRecipientSuggestionsOptions = {
  userId: number;
  teamId: number;
  query: string;
};

const MAX_SUGGESTIONS = 5;

export const getRecipientSuggestions = async ({ userId, teamId, query }: GetRecipientSuggestionsOptions) => {
  const trimmedQuery = query.trim();

  const nameEmailFilter = trimmedQuery
    ? {
        OR: [
          {
            name: {
              contains: trimmedQuery,
              mode: Prisma.QueryMode.insensitive,
            },
          },
          {
            email: {
              contains: trimmedQuery,
              mode: Prisma.QueryMode.insensitive,
            },
          },
        ],
      }
    : {};

  // Step 1: Fetch recent historical recipients from team documents.
  const recipients = await prisma.recipient.findMany({
    where: {
      envelope: {
        type: EnvelopeType.DOCUMENT,
        team: buildTeamWhereQuery({ teamId, userId }),
      },
      ...nameEmailFilter,
    },
    select: {
      name: true,
      email: true,
      envelope: {
        select: {
          createdAt: true,
        },
      },
    },
    distinct: ['email'],
    orderBy: {
      envelope: {
        createdAt: 'desc',
      },
    },
    take: MAX_SUGGESTIONS,
  });

  const suggestions = recipients.map((r) => ({
    name: r.name,
    email: r.email,
  }));

  // Step 2: If teamId is provided and we have room, fill remaining slots with team members.
  if (teamId && suggestions.length < MAX_SUGGESTIONS) {
    const teamMembers = await prisma.organisationMember.findMany({
      where: {
        user: {
          ...nameEmailFilter,
          NOT: { id: userId },
        },
        organisationGroupMembers: {
          some: {
            group: {
              teamGroups: {
                some: { teamId },
              },
            },
          },
        },
      },
      include: {
        user: {
          select: {
            email: true,
            name: true,
          },
        },
      },
      take: MAX_SUGGESTIONS,
    });

    // Build a lowercase email set for case-insensitive deduplication.
    const seenEmails = new Set(suggestions.map((s) => s.email.toLowerCase()));

    for (const member of teamMembers) {
      if (suggestions.length >= MAX_SUGGESTIONS) break;

      const emailLower = member.user.email.toLowerCase();

      if (!seenEmails.has(emailLower)) {
        seenEmails.add(emailLower);
        suggestions.push({
          name: member.user.name,
          email: member.user.email,
        });
      }
    }
  }

  return suggestions;
};
