import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock @documenso/prisma to avoid real database connections.
vi.mock('@documenso/prisma', () => ({
  prisma: {
    recipient: { findMany: vi.fn().mockResolvedValue([]) },
    organisationMember: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

// Mock @prisma/client since the generated client may not be available in unit tests.
vi.mock('@prisma/client', () => ({
  EnvelopeType: { DOCUMENT: 'DOCUMENT', TEMPLATE: 'TEMPLATE' },
  Prisma: { QueryMode: { default: 'default', insensitive: 'insensitive' } },
  TeamMemberRole: { ADMIN: 'ADMIN', MANAGER: 'MANAGER', MEMBER: 'MEMBER' },
  OrganisationGroupType: {
    INTERNAL_ORGANISATION: 'INTERNAL_ORGANISATION',
    INTERNAL_TEAM: 'INTERNAL_TEAM',
    CUSTOM: 'CUSTOM',
  },
  DocumentVisibility: {
    EVERYONE: 'EVERYONE',
    MANAGER_AND_ABOVE: 'MANAGER_AND_ABOVE',
    ADMIN: 'ADMIN',
  },
}));

import { prisma } from '@documenso/prisma';
import { getRecipientSuggestions } from './get-recipient-suggestions';

// --- helpers ----------------------------------------------------------------

const createMockRecipient = (email: string, name: string, createdAt: Date) => ({
  email,
  name,
  envelope: { createdAt },
});

const createMockTeamMember = (email: string, name: string) => ({
  user: { email, name },
});

const mockRecipients = (data: unknown[]) =>
  vi.mocked(prisma.recipient.findMany).mockResolvedValue(data as never);

const mockTeamMembers = (data: unknown[]) =>
  vi.mocked(prisma.organisationMember.findMany).mockResolvedValue(data as never);

// --- tests ------------------------------------------------------------------

describe('getRecipientSuggestions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRecipients([]);
    mockTeamMembers([]);
  });

  describe('empty query', () => {
    it('should return an empty array when there are no recipients and no team members', async () => {
      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      expect(result).toEqual([]);
    });

    it('should return only recipients when no team members match', async () => {
      mockRecipients([
        createMockRecipient('a@test.com', 'A', new Date('2024-01-03')),
        createMockRecipient('b@test.com', 'B', new Date('2024-01-02')),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      expect(result).toEqual([
        { email: 'a@test.com', name: 'A' },
        { email: 'b@test.com', name: 'B' },
      ]);
    });

    it('should pad with team members up to 5 when recipients are fewer', async () => {
      mockRecipients([
        createMockRecipient('a@test.com', 'A', new Date('2024-01-01')),
      ]);
      mockTeamMembers([
        createMockTeamMember('member1@test.com', 'Member 1'),
        createMockTeamMember('member2@test.com', 'Member 2'),
        createMockTeamMember('member3@test.com', 'Member 3'),
        createMockTeamMember('member4@test.com', 'Member 4'),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      expect(result).toHaveLength(5);
      expect(result[0]).toEqual({ email: 'a@test.com', name: 'A' });
      expect(result[1]).toEqual({ email: 'member1@test.com', name: 'Member 1' });
      expect(result[4]).toEqual({ email: 'member4@test.com', name: 'Member 4' });
    });

    it('should not exceed 5 results even if more are available', async () => {
      mockRecipients([
        createMockRecipient('a@test.com', 'A', new Date('2024-01-01')),
        createMockRecipient('b@test.com', 'B', new Date('2024-01-02')),
        createMockRecipient('c@test.com', 'C', new Date('2024-01-03')),
      ]);
      mockTeamMembers([
        createMockTeamMember('d@test.com', 'D'),
        createMockTeamMember('e@test.com', 'E'),
        createMockTeamMember('f@test.com', 'F'),
        createMockTeamMember('g@test.com', 'G'),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      expect(result).toHaveLength(5);
    });

    it('should not add team members when recipients already fill 5 slots', async () => {
      mockRecipients([
        createMockRecipient('a@test.com', 'A', new Date('2024-01-01')),
        createMockRecipient('b@test.com', 'B', new Date('2024-01-02')),
        createMockRecipient('c@test.com', 'C', new Date('2024-01-03')),
        createMockRecipient('d@test.com', 'D', new Date('2024-01-04')),
        createMockRecipient('e@test.com', 'E', new Date('2024-01-05')),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      expect(result).toHaveLength(5);
      expect(result.map((r) => r.email)).toEqual([
        'a@test.com',
        'b@test.com',
        'c@test.com',
        'd@test.com',
        'e@test.com',
      ]);
      // organisationMember.findMany should not be called since we already have 5
      expect(prisma.organisationMember.findMany).not.toHaveBeenCalled();
    });
  });

  describe('name search', () => {
    it('should return matching recipients and pad with team members', async () => {
      mockRecipients([
        createMockRecipient('john@test.com', 'John Smith', new Date('2024-01-01')),
      ]);
      mockTeamMembers([
        createMockTeamMember('johnny@test.com', 'Johnny Doe'),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: 'John',
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ email: 'john@test.com', name: 'John Smith' });
      expect(result[1]).toEqual({ email: 'johnny@test.com', name: 'Johnny Doe' });
    });

    it('should fill up to 5 with team members when few recipients match', async () => {
      mockRecipients([]);
      mockTeamMembers([
        createMockTeamMember('alice@test.com', 'Alice'),
        createMockTeamMember('alicia@test.com', 'Alicia'),
        createMockTeamMember('ali@test.com', 'Ali'),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: 'Ali',
      });

      expect(result).toHaveLength(3);
      expect(result.map((r) => r.name)).toEqual(['Alice', 'Alicia', 'Ali']);
    });
  });

  describe('email case-insensitive deduplication', () => {
    it('should skip team members whose email differs only in casing from a recipient', async () => {
      mockRecipients([
        createMockRecipient('John@Example.COM', 'John', new Date('2024-01-01')),
      ]);
      mockTeamMembers([
        createMockTeamMember('john@example.com', 'John Team'),
        createMockTeamMember('jane@test.com', 'Jane'),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ email: 'John@Example.COM', name: 'John' });
      expect(result[1]).toEqual({ email: 'jane@test.com', name: 'Jane' });
    });

    it('should deduplicate mixed-case emails among team members themselves', async () => {
      mockRecipients([]);
      mockTeamMembers([
        createMockTeamMember('BOB@test.com', 'Bob'),
        createMockTeamMember('bob@Test.com', 'Bobby'),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      // Only the first occurrence should appear.
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ email: 'BOB@test.com', name: 'Bob' });
    });

    it('should handle all-uppercase vs all-lowercase emails', async () => {
      mockRecipients([
        createMockRecipient('user@DOMAIN.com', 'User', new Date('2024-01-01')),
      ]);
      mockTeamMembers([
        createMockTeamMember('USER@domain.COM', 'User Dup'),
        createMockTeamMember('other@test.com', 'Other'),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      expect(result).toHaveLength(2);
      expect(result.map((r) => r.email)).toEqual(['user@DOMAIN.com', 'other@test.com']);
    });
  });

  describe('current user exclusion', () => {
    it('should not include the current user in team member suggestions', async () => {
      mockRecipients([]);
      // The service passes NOT: { id: userId } to Prisma, so in a real scenario
      // the current user would be excluded by the DB query. We simulate the DB
      // returning other members only.
      mockTeamMembers([
        createMockTeamMember('other@test.com', 'Other User'),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 1,
        query: '',
      });

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ email: 'other@test.com', name: 'Other User' });
    });
  });

  describe('teamId guard', () => {
    it('should skip team member lookup when teamId is falsy (0)', async () => {
      mockRecipients([
        createMockRecipient('a@test.com', 'A', new Date('2024-01-01')),
      ]);

      const result = await getRecipientSuggestions({
        userId: 1,
        teamId: 0,
        query: '',
      });

      expect(result).toHaveLength(1);
      expect(prisma.organisationMember.findMany).not.toHaveBeenCalled();
    });
  });
});
