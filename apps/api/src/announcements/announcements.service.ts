import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAnnouncementDto, UpdateAnnouncementDto } from './dto/announcements.dto';
import { writeAudit } from '../common/audit/audit';

@Injectable()
export class AnnouncementsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(campusId?: string, includeExpired = false) {
    const now = new Date();
    const list = await this.prisma.announcement.findMany({
      where: {
        ...(campusId ? { campusId } : {}),
        ...(includeExpired
          ? {}
          : {
              AND: [
                { OR: [{ publishedAt: null }, { publishedAt: { lte: now } }] },
                { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
              ],
            }),
      },
      include: {
        author: {
          select: { displayName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return list.map((a) => ({
      id: a.id,
      campusId: a.campusId,
      title: a.title,
      summary: a.body.length > 140 ? `${a.body.slice(0, 137)}...` : a.body,
      content: a.body,
      publisher: a.author?.displayName || 'HU Administration',
      publishedAt: a.publishedAt || a.createdAt,
      expiresAt: a.expiresAt,
      createdAt: a.createdAt,
    }));
  }

  async create(authorId: string, dto: CreateAnnouncementDto) {
    const campus = await this.prisma.campus.findUnique({ where: { id: dto.campusId } });
    if (!campus) {
      throw new NotFoundException('Campus not found');
    }

    const announcement = await this.prisma.announcement.create({
      data: {
        campusId: dto.campusId,
        authorId,
        title: dto.title,
        body: dto.body,
        publishedAt: dto.publishedAt ? new Date(dto.publishedAt) : new Date(),
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });

    await writeAudit(this.prisma, {
      actorId: authorId,
      campusId: dto.campusId,
      action: 'announcement.create',
      entityType: 'Announcement',
      entityId: announcement.id,
    });

    return announcement;
  }

  async update(id: string, dto: UpdateAnnouncementDto, actorId?: string) {
    const existing = await this.prisma.announcement.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Announcement not found');
    }

    const announcement = await this.prisma.announcement.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.body !== undefined ? { body: dto.body } : {}),
        ...(dto.publishedAt !== undefined
          ? { publishedAt: dto.publishedAt ? new Date(dto.publishedAt) : null }
          : {}),
        ...(dto.expiresAt !== undefined
          ? { expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null }
          : {}),
      },
    });

    await writeAudit(this.prisma, {
      actorId: actorId ?? null,
      campusId: existing.campusId,
      action: 'announcement.update',
      entityType: 'Announcement',
      entityId: id,
    });

    return announcement;
  }

  async remove(id: string, actorId?: string) {
    const existing = await this.prisma.announcement.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Announcement not found');
    }

    await this.prisma.announcement.delete({ where: { id } });

    await writeAudit(this.prisma, {
      actorId: actorId ?? null,
      campusId: existing.campusId,
      action: 'announcement.delete',
      entityType: 'Announcement',
      entityId: id,
    });

    return { success: true };
  }
}