import { BadRequestException } from '@nestjs/common';
import { HousingService } from '../src/housing/housing.service';
import { parseMinorUnits } from '../src/common/utils/money';

describe('HousingService', () => {
  it('persists rentMinor as a BigInt (regression: whitelist used to strip it -> BigInt(undefined) 500)', async () => {
    const create = jest
      .fn()
      .mockImplementation(({ data }: any) => Promise.resolve({ id: 'listing-1', ...data }));
    const service = new HousingService({ housingListing: { create } } as any);

    const result = await service.createListing('landlord-1', {
      campusId: 'campus-1',
      title: 'Furnished room near Gate 2',
      location: 'Bate, 5 min from Main Gate 2',
      rentMinor: '250000',
      contactPhone: '+251911223344',
    } as any);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ rentMinor: BigInt(250000) }),
      }),
    );
    expect(result.rentMinor).toBe('250000');
  });

  it('accepts rentMinor as a non-negative integer number', async () => {
    const create = jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 'l', ...data }));
    const service = new HousingService({ housingListing: { create } } as any);

    await service.createListing('landlord-1', {
      campusId: 'campus-1',
      title: 'T',
      location: 'L',
      rentMinor: 250000,
      contactPhone: '+251911223344',
    } as any);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ rentMinor: BigInt(250000) }) }),
    );
  });
});

describe('parseMinorUnits', () => {
  it.each(['0', '1', '250000'])('accepts the integer string %p', (value) => {
    expect(parseMinorUnits(value, 'rentMinor')).toBe(BigInt(value));
  });

  it.each([0, 250000])('accepts the integer number %p', (value) => {
    expect(parseMinorUnits(value, 'rentMinor')).toBe(BigInt(value));
  });

  it.each([
    ['12.5', 'decimal string'],
    ['-1', 'negative string'],
    ['abc', 'non-numeric string'],
    ['', 'empty string'],
  ])('rejects %p (%s) with a 400', (value) => {
    expect(() => parseMinorUnits(value, 'rentMinor')).toThrow(BadRequestException);
  });

  it.each([-1, 1.5, Number.NaN, Infinity])('rejects the number %p with a 400', (value) => {
    expect(() => parseMinorUnits(value, 'rentMinor')).toThrow(BadRequestException);
  });

  it('rejects undefined instead of throwing a raw TypeError', () => {
    expect(() => parseMinorUnits(undefined, 'rentMinor')).toThrow(BadRequestException);
  });
});