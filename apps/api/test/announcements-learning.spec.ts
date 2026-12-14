import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AnnouncementsService } from '../src/announcements/announcements.service';
import { LearningService } from '../src/learning/learning.service';
import { assertCampusAccess } from '../src/common/authz/campus-access';

describe('AnnouncementsService', () => {
  let service: AnnouncementsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      campus: { findUnique: jest.fn().mockResolvedValue({ id: 'campus-1', isActive: true }) },
      announcement: {
        create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'ann-1', ...data })),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new AnnouncementsService(prisma);
  });

  it('creates an announcement with a publication time', async () => {
    const result = await service.create('admin-1', {
      campusId: 'campus-1',
      title: 'Exam timetable',
      body: 'The timetable is out.',
    });

    expect(prisma.announcement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          authorId: 'admin-1',
          campusId: 'campus-1',
          publishedAt: expect.any(Date),
        }),
      }),
    );
    expect(result.id).toBe('ann-1');
  });

  it('rejects an unknown campus', async () => {
    prisma.campus.findUnique.mockResolvedValue(null);
    await expect(
      service.create('admin-1', { campusId: 'nope', title: 'T', body: 'B' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('hides expired and unpublished announcements by default', async () => {
    await service.findAll('campus-1');

    const where = prisma.announcement.findMany.mock.calls[0][0].where;
    expect(where.campusId).toBe('campus-1');
    expect(where.AND).toHaveLength(2);
    expect(where.AND[1].OR).toContainEqual({ expiresAt: { gt: expect.any(Date) } });
  });

  it('includes expired announcements when explicitly requested', async () => {
    await service.findAll('campus-1', true);
    expect(prisma.announcement.findMany.mock.calls[0][0].where).toEqual({ campusId: 'campus-1' });
  });

  it('404s when updating a missing announcement', async () => {
    prisma.announcement.findUnique.mockResolvedValue(null);
    await expect(service.update('missing', { title: 'New' })).rejects.toThrow(NotFoundException);
  });

  it('404s when deleting a missing announcement', async () => {
    prisma.announcement.findUnique.mockResolvedValue(null);
    await expect(service.remove('missing')).rejects.toThrow(NotFoundException);
  });
});

describe('LearningService moderation', () => {
  let service: LearningService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      learningResource: {
        create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'res-1', ...data })),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'res-1', ...data })),
      },
    };
    service = new LearningService(prisma);
  });

  it('holds a new upload for approval instead of publishing it', async () => {
    await service.createResource('student-1', {
      campusId: 'campus-1',
      title: 'Lecture notes',
      department: 'CS',
      courseCode: 'CS101',
      fileUrl: '/uploads/notes.pdf',
    } as any);

    expect(prisma.learningResource.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isApproved: false }) }),
    );
  });

  it.each(['javascript:alert(1)', 'data:text/html,<script>', 'http://evil.example/x', ' /uploads/../etc/passwd'])(
    'rejects an unsafe fileUrl (%s)',
    async (fileUrl) => {
      await expect(
        service.createResource('student-1', {
          campusId: 'campus-1',
          title: 'T',
          department: 'CS',
          courseCode: 'CS101',
          fileUrl,
        } as any),
      ).rejects.toThrow(BadRequestException);
    },
  );

  it('accepts https links', async () => {
    await service.createResource('student-1', {
      campusId: 'campus-1',
      title: 'T',
      department: 'CS',
      courseCode: 'CS101',
      fileUrl: 'https://example.edu/notes.pdf',
    } as any);
    expect(prisma.learningResource.create).toHaveBeenCalled();
  });

  it('approves a resource', async () => {
    prisma.learningResource.findUnique.mockResolvedValue({ id: 'res-1', campusId: 'campus-1' });
    await service.setApproval('res-1', true, 'admin-1');
    expect(prisma.learningResource.update).toHaveBeenCalledWith({
      where: { id: 'res-1' },
      data: { isApproved: true },
    });
  });

  it('404s when approving a missing resource', async () => {
    prisma.learningResource.findUnique.mockResolvedValue(null);
    await expect(service.setApproval('missing', true)).rejects.toThrow(NotFoundException);
  });

  it('lists only unapproved resources for review', async () => {
    await service.getPendingResources('campus-1');

    expect(prisma.learningResource.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isApproved: false, campusId: 'campus-1' },
      }),
    );
  });
});

describe('assertCampusAccess', () => {
  const baseUser = {
    id: 'u1',
    email: null,
    phone: null,
    displayName: 'User',
    roles: ['student'],
    campusIds: ['campus-1'],
  };

  it('allows a member of the campus', () => {
    expect(() => assertCampusAccess(baseUser, 'campus-1')).not.toThrow();
  });

  it('rejects a non-member', () => {
    expect(() => assertCampusAccess(baseUser, 'campus-2')).toThrow(ForbiddenException);
  });

  it('allows campus admins everywhere', () => {
    expect(() =>
      assertCampusAccess({ ...baseUser, roles: ['campus_admin'], campusIds: [] }, 'campus-9'),
    ).not.toThrow();
  });

  it('ignores an absent campusId', () => {
    expect(() => assertCampusAccess(baseUser, null)).not.toThrow();
  });
});