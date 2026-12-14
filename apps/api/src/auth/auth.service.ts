import { Injectable, BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto, LoginDto } from '@campusflow/contracts';
import { CampusRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { signAccessToken } from '../common/auth-token';
import { randomBytes, createHash } from 'crypto';
import { writeAudit } from '../common/audit/audit';

/**
 * Refresh tokens are bearer credentials. Store only a hash so a database leak
 * cannot be replayed, exactly like a password.
 */
function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(dto: RegisterDto) {
    if (dto.email) {
      const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (existing) throw new ConflictException('Email already registered');
    }

    if (dto.phone) {
      const existing = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
      if (existing) throw new ConflictException('Phone number already registered');
    }

    const campus = await this.prisma.campus.findUnique({ where: { id: dto.campusId } });
    if (!campus || !campus.isActive) {
      throw new BadRequestException('Campus not found or inactive');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    let user;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        // Serialize the "first user becomes admin" decision. Without the lock
        // two concurrent registrations both saw count() === 0 and both were
        // made campus_admin.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('campusflow:first_user'))`;

        const existingUsersCount = await tx.user.count();
        const assignedRole =
          existingUsersCount === 0 ? CampusRole.campus_admin : CampusRole.student;

        return tx.user.create({
          data: {
            email: dto.email,
            phone: dto.phone,
            displayName: dto.displayName,
            passwordHash,
            memberships: {
              create: {
                campusId: dto.campusId,
                role: assignedRole,
              },
            },
          },
          include: {
            memberships: true,
          },
        });
      });
    } catch (err: any) {
      // Unique violations can still slip past the pre-check above under a race.
      if (err?.code === 'P2002') {
        throw new ConflictException('Email or phone number already registered');
      }
      throw err;
    }

    const roles = user.memberships.map((m) => m.role);
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      roles,
    });

    // Generate refresh token (random 32-byte string) and persist it
    const refreshToken = randomBytes(32).toString('hex');
    const refreshTokenExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await this.prisma.refreshToken.create({
      data: {
        token: hashRefreshToken(refreshToken),
        userId: user.id,
        expiresAt: refreshTokenExpiry,
      },
    });

    await writeAudit(this.prisma, {
      actorId: user.id,
      campusId: dto.campusId,
      action: 'auth.register',
      entityType: 'User',
      entityId: user.id,
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        phone: user.phone,
        status: user.status,
        memberships: user.memberships.map((m) => ({
          campusId: m.campusId,
          role: m.role,
        })),
      },
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: dto.identifier }, { phone: dto.identifier }],
      },
      include: {
        memberships: true,
      },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const roles = user.memberships.map((m) => m.role);
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      roles,
    });

    // Generate refresh token (random 32-byte string) and persist it
    const refreshToken = randomBytes(32).toString('hex');
    const refreshTokenExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await this.prisma.refreshToken.create({
      data: {
        token: hashRefreshToken(refreshToken),
        userId: user.id,
        expiresAt: refreshTokenExpiry,
      },
    });

    await writeAudit(this.prisma, {
      actorId: user.id,
      campusId: user.memberships[0]?.campusId ?? null,
      action: 'auth.login',
      entityType: 'User',
      entityId: user.id,
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        phone: user.phone,
        status: user.status,
        memberships: user.memberships.map((m) => ({
          campusId: m.campusId,
          role: m.role,
        })),
      },
    };
  }

  async refreshTokens(refreshToken: string) {
    // Find the refresh token in the database (stored hashed)
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token: hashRefreshToken(refreshToken) },
      include: { user: { include: { memberships: true } } },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Check if token is revoked
    if (storedToken.revokedAt !== null) {
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    // Check if token is expired
    if (storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    const user = storedToken.user;

    // Check user is still active
    if (user.status !== 'active') {
      throw new UnauthorizedException('User account is not active');
    }

    // Check user has at least one active membership
    const activeMemberships = user.memberships.filter((m) => m.status === 'active');
    if (activeMemberships.length === 0) {
      throw new UnauthorizedException('No active campus memberships found');
    }

    // Token rotation: revoke the old token atomically. If two requests race,
// only one conditional update succeeds; the loser must not receive a new
// token pair built on a token that was just revoked.
    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: storedToken.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) {
      throw new UnauthorizedException('Refresh token has already been used');
    }

    const roles = activeMemberships.map((m) => m.role);
    const newAccessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      roles,
    });

    const newRefreshToken = randomBytes(32).toString('hex');
    const newRefreshTokenExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await this.prisma.refreshToken.create({
      data: {
        token: hashRefreshToken(newRefreshToken),
        userId: user.id,
        expiresAt: newRefreshTokenExpiry,
      },
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      user: {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        phone: user.phone,
        status: user.status,
        memberships: activeMemberships.map((m) => ({
          campusId: m.campusId,
          role: m.role,
        })),
      },
    };
  }

  async logout(refreshToken: string) {
    const tokenHash = hashRefreshToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { token: tokenHash },
      select: { userId: true },
    });

    // Revoke the refresh token (stored hashed)
    await this.prisma.refreshToken.updateMany({
      where: { token: tokenHash },
      data: { revokedAt: new Date() },
    });

    await writeAudit(this.prisma, {
      actorId: stored?.userId ?? null,
      action: 'auth.logout',
      entityType: 'RefreshToken',
      entityId: null,
    });

    return { success: true, message: 'Logged out successfully' };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { memberships: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return {
      id: user.id,
      displayName: user.displayName,
      email: user.email,
      phone: user.phone,
      status: user.status,
      roles: user.memberships.map((m) => m.role),
      memberships: user.memberships.map((m) => ({
        campusId: m.campusId,
        role: m.role,
      })),
    };
  }
}
