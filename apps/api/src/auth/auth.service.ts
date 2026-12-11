import { Injectable, ConflictException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto, LoginDto } from '@campusflow/contracts';
import { CampusRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { signAccessToken, verifyAccessToken } from '../common/auth-token';
import { randomBytes } from 'crypto';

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

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    const user = await this.prisma.$transaction(async (tx) => {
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
        token: refreshToken,
        userId: user.id,
        expiresAt: refreshTokenExpiry,
      },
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
        token: refreshToken,
        userId: user.id,
        expiresAt: refreshTokenExpiry,
      },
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
    // Find the refresh token in the database
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token: refreshToken },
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

    // Token rotation: revoke the old token and issue a new one
    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });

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
        token: newRefreshToken,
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
    // Revoke the refresh token
    await this.prisma.refreshToken.updateMany({
      where: { token: refreshToken },
      data: { revokedAt: new Date() },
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
