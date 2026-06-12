import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRecipientFindMany, mockOrgMemberFindMany } = vi.hoisted(() => ({
  mockRecipientFindMany: vi.fn(),
  mockOrgMemberFindMany: vi.fn(),
}));

vi.mock('@documenso/prisma', () => ({
  prisma: {
    recipient: { findMany: mockRecipientFindMany },
    organisationMember: { findMany: mockOrgMemberFindMany },
  },
}));

vi.mock('@documenso/lib/utils/teams', () => ({
  buildTeamWhereQuery: vi.fn(() => ({ id: 1 })),
}));

vi.mock('@prisma/client', () => ({
  EnvelopeType: { DOCUMENT: 'DOCUMENT' },
  Prisma: { QueryMode: { insensitive: 'insensitive' } },
}));

// Import after mocks are set up.
// eslint-disable-next-line import/order
import { getRecipientSuggestions } from './get-recipient-suggestions';

const makeRecipient = (email: string, name: string | null = null) => ({
  email,
  name,
  envelope: { createdAt: new Date() },
});

const makeOrgMember = (email: string, name: string | null = null) => ({
  user: { email, name },
});

beforeEach(() => {
  mockRecipientFindMany.mockReset();
  mockOrgMemberFindMany.mockReset();
});

describe('getRecipientSuggestions', () => {
  describe('empty query', () => {
    it('should return history recipients when query is empty', async () => {
      const recipients = [makeRecipient('a@test.com', 'Alice'), makeRecipient('b@test.com', 'Bob')];

      mockRecipientFindMany.mockResolvedValue(recipients);
      mockOrgMemberFindMany.mockResolvedValue([]);

      const result = await getRecipientSuggestions({ userId: 1, teamId: 10, query: '' });

      expect(result).toEqual(recipients);
    });

    it('should not query team members when teamId is falsy', async () => {
      const recipients = [makeRecipient('a@test.com')];

      mockRecipientFindMany.mockResolvedValue(recipients);

      const result = await getRecipientSuggestions({ userId: 1, teamId: 0, query: '' });

      expect(result).toEqual(recipients);
      expect(mockOrgMemberFindMany).not.toHaveBeenCalled();
    });
  });

  describe('name search', () => {
    it('should return matching recipients by name', async () => {
      const recipients = [makeRecipient('alice@test.com', 'Alice')];

      mockRecipientFindMany.mockResolvedValue(recipients);
      mockOrgMemberFindMany.mockResolvedValue([]);

      const result = await getRecipientSuggestions({ userId: 1, teamId: 10, query: 'Alice' });

      expect(result).toEqual(recipients);
      // Verify the query was passed to prisma.
      expect(mockRecipientFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({ name: expect.objectContaining({ contains: 'Alice' }) }),
            ]),
          }),
        }),
      );
    });
  });

  describe('team member backfill', () => {
    it('should backfill with multiple team members up to 5 total', async () => {
      const recipients = [makeRecipient('a@test.com', 'Alice')];
      const teamMembers = [
        makeOrgMember('b@test.com', 'Bob'),
        makeOrgMember('c@test.com', 'Carol'),
        makeOrgMember('d@test.com', 'Dave'),
      ];

      mockRecipientFindMany.mockResolvedValue(recipients);
      mockOrgMemberFindMany.mockResolvedValue(teamMembers);

      const result = await getRecipientSuggestions({ userId: 1, teamId: 10, query: '' });

      expect(result).toHaveLength(4);
      expect(result[0]).toEqual(recipients[0]);
      expect(result[1]).toEqual({ email: 'b@test.com', name: 'Bob' });
      expect(result[2]).toEqual({ email: 'c@test.com', name: 'Carol' });
      expect(result[3]).toEqual({ email: 'd@test.com', name: 'Dave' });
    });

    it('should not exceed 5 results when backfilling', async () => {
      const recipients = [
        makeRecipient('a@test.com', 'A'),
        makeRecipient('b@test.com', 'B'),
        makeRecipient('c@test.com', 'C'),
      ];
      const teamMembers = [
        makeOrgMember('d@test.com', 'D'),
        makeOrgMember('e@test.com', 'E'),
        makeOrgMember('f@test.com', 'F'),
      ];

      mockRecipientFindMany.mockResolvedValue(recipients);
      mockOrgMemberFindMany.mockResolvedValue(teamMembers);

      const result = await getRecipientSuggestions({ userId: 1, teamId: 10, query: '' });

      expect(result).toHaveLength(5);
      // First 3 are history, then 2 team members to fill up to 5.
      expect(result[3]).toEqual({ email: 'd@test.com', name: 'D' });
      expect(result[4]).toEqual({ email: 'e@test.com', name: 'E' });
    });

    it('should not append team members when history already has 5', async () => {
      const recipients = Array.from({ length: 5 }, (_, i) =>
        makeRecipient(`user${i}@test.com`, `User${i}`),
      );

      mockRecipientFindMany.mockResolvedValue(recipients);
      mockOrgMemberFindMany.mockResolvedValue([makeOrgMember('extra@test.com', 'Extra')]);

      const result = await getRecipientSuggestions({ userId: 1, teamId: 10, query: '' });

      expect(result).toHaveLength(5);
      expect(result).toEqual(recipients);
    });
  });

  describe('email case-insensitive dedup', () => {
    it('should deduplicate team members by case-insensitive email', async () => {
      const recipients = [makeRecipient('Alice@Test.com', 'Alice')];
      const teamMembers = [
        makeOrgMember('alice@test.com', 'Alice Dup'),
        makeOrgMember('bob@test.com', 'Bob'),
      ];

      mockRecipientFindMany.mockResolvedValue(recipients);
      mockOrgMemberFindMany.mockResolvedValue(teamMembers);

      const result = await getRecipientSuggestions({ userId: 1, teamId: 10, query: '' });

      // alice@test.com should be deduped (matches Alice@Test.com), only bob added.
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual(recipients[0]);
      expect(result[1]).toEqual({ email: 'bob@test.com', name: 'Bob' });
    });

    it('should deduplicate among team members themselves', async () => {
      const recipients: ReturnType<typeof makeRecipient>[] = [];
      const teamMembers = [
        makeOrgMember('Alice@test.com', 'Alice 1'),
        makeOrgMember('alice@test.com', 'Alice 2'),
        makeOrgMember('bob@test.com', 'Bob'),
      ];

      mockRecipientFindMany.mockResolvedValue(recipients);
      mockOrgMemberFindMany.mockResolvedValue(teamMembers);

      const result = await getRecipientSuggestions({ userId: 1, teamId: 10, query: '' });

      // Only Alice 1 and Bob should appear (Alice 2 is a case-insensitive dup).
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ email: 'Alice@test.com', name: 'Alice 1' });
      expect(result[1]).toEqual({ email: 'bob@test.com', name: 'Bob' });
    });
  });

  describe('current user exclusion', () => {
    it('should pass NOT filter for current userId to team member query', async () => {
      mockRecipientFindMany.mockResolvedValue([]);
      mockOrgMemberFindMany.mockResolvedValue([]);

      await getRecipientSuggestions({ userId: 42, teamId: 10, query: '' });

      expect(mockOrgMemberFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            user: expect.objectContaining({
              NOT: { id: 42 },
            }),
          }),
        }),
      );
    });
  });
});
