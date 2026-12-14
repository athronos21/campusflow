import { Injectable, CanActivate, ExecutionContext, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { verifyAccessToken } from '../auth-token';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    // Reject requests without valid Bearer token
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    const token = authHeader.split(' ')[1];
    const claims = verifyAccessToken(token);

    // Reject invalid or expired tokens
    if (!claims) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      include: { memberships: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Reject suspended or deleted users
    if (user.status !== 'active') {
      throw new ForbiddenException('User account is not active');
    }

    // Filter to only active memberships
    const activeMemberships = user.memberships.filter((m) => m.status === 'active');

    if (activeMemberships.length === 0) {
      throw new ForbiddenException('No active campus memberships found');
    }

    request.user = {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      roles: activeMemberships.map((m) => m.role),
      campusIds: activeMemberships.map((m) => m.campusId),
    };

    return true;
  }
}
