import { ForbiddenException } from '@nestjs/common';
import { AuthenticatedUser } from '../decorators/current-user.decorator';

/**
 * Reject writes that target a campus the caller does not belong to.
 *
 * The body of most write endpoints carries a `campusId`; without this check a
 * student could create orders/events/listings/resources on any campus. Campus
 * admins are allowed everywhere (they are the platform operators).
 */
export function assertCampusAccess(
  user: AuthenticatedUser,
  campusId: string | null | undefined,
): void {
  if (!campusId) return;
  if (user.roles.includes('campus_admin')) return;
  if (user.campusIds?.includes(campusId)) return;
  throw new ForbiddenException('You are not a member of this campus');
}