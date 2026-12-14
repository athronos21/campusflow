import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLearningResourceDto } from './dto/learning.dto';
import { writeAudit } from '../common/audit/audit';

/**
 * Resources are shown to every student, so only accept a local upload path or
 * an https URL. This stops `javascript:`/`data:` URLs and arbitrary external
 * links from being published as study material.
 */
function assertSafeFileUrl(fileUrl: string) {
  const value = (fileUrl || '').trim();
  const isLocalUpload = value.startsWith('/uploads/') && !value.includes('..');
  const isHttps = value.startsWith('https://');
  if (!isLocalUpload && !isHttps) {
    throw new BadRequestException('Resource fileUrl must be an /uploads/ path or an https URL');
  }
  return value;
}

@Injectable()
export class LearningService {
  constructor(private prisma: PrismaService) {}

  async getResources(campusId?: string, department?: string, courseCode?: string, resourceType?: string) {
    return this.prisma.learningResource.findMany({
      where: {
        isApproved: true,
        ...(campusId ? { campusId } : {}),
        ...(department ? { department: { contains: department, mode: 'insensitive' } } : {}),
        ...(courseCode ? { courseCode: { contains: courseCode, mode: 'insensitive' } } : {}),
        ...(resourceType ? { resourceType: resourceType as any } : {}),
      },
      include: {
        uploader: {
          select: { displayName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getResourceById(id: string) {
    const resource = await this.prisma.learningResource.findUnique({
      where: { id },
      include: {
        uploader: {
          select: { displayName: true },
        },
      },
    });

    if (!resource) throw new NotFoundException('Learning resource not found');

    return resource;
  }

  async createResource(uploaderId: string, dto: CreateLearningResourceDto) {
    return this.prisma.learningResource.create({
      data: {
        campusId: dto.campusId,
        uploaderId,
        title: dto.title,
        description: dto.description,
        department: dto.department,
        courseCode: dto.courseCode,
        resourceType: dto.resourceType || 'lecture_note',
        fileUrl: assertSafeFileUrl(dto.fileUrl),
        // Uploads are not trust-verified: hold them for moderator approval
        // instead of publishing to every student immediately.
        isApproved: false,
      },
      include: {
        uploader: {
          select: { displayName: true },
        },
      },
    });
  }

  async setApproval(id: string, approved: boolean, actorId?: string) {
    const resource = await this.prisma.learningResource.findUnique({ where: { id } });
    if (!resource) {
      throw new NotFoundException('Learning resource not found');
    }

    const updated = await this.prisma.learningResource.update({
      where: { id },
      data: { isApproved: approved },
    });

    await writeAudit(this.prisma, {
      actorId: actorId ?? null,
      campusId: resource.campusId,
      action: approved ? 'learning.approve' : 'learning.reject',
      entityType: 'LearningResource',
      entityId: id,
    });

    return updated;
  }

  async recordDownload(id: string) {
    const resource = await this.prisma.learningResource.findUnique({
      where: { id },
    });

    if (!resource) throw new NotFoundException('Learning resource not found');

    const updated = await this.prisma.learningResource.update({
      where: { id },
      data: {
        downloadCount: { increment: 1 },
      },
    });

    return {
      message: 'Download recorded successfully',
      fileUrl: updated.fileUrl,
      downloadCount: updated.downloadCount,
    };
  }

  async getMyResources(uploaderId: string) {
    return this.prisma.learningResource.findMany({
      where: { uploaderId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPendingResources(campusId?: string) {
    return this.prisma.learningResource.findMany({
      where: {
        isApproved: false,
        ...(campusId ? { campusId } : {}),
      },
      include: {
        uploader: { select: { displayName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
