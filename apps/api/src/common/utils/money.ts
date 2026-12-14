import { BadRequestException } from '@nestjs/common';

/**
 * Parse a client-supplied amount into integer minor units (ETB cents).
 *
 * Rejects non-integers, negative values, and anything that is not a plain
 * integer string/number, so a bad payload yields a 400 instead of a raw
 * `TypeError`/`RangeError` (500) from `BigInt()`.
 */
export function parseMinorUnits(value: unknown, field: string): bigint {
  const raw = typeof value === 'string' ? value.trim() : value;
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    throw new BadRequestException(`${field} must be an integer amount in minor units`);
  }
  if (typeof raw === 'string' && !/^\d+$/.test(raw)) {
    throw new BadRequestException(`${field} must be a whole number in minor units`);
  }
  if (typeof raw === 'number' && (!Number.isInteger(raw) || raw < 0)) {
    throw new BadRequestException(`${field} must be a whole, non-negative number in minor units`);
  }
  return BigInt(raw);
}