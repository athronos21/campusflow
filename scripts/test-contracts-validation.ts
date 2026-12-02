import {
  InitiateWalletTransferSchema,
  TopupWalletSchema,
  RecordMealScanSchema,
  BusinessTypeEnum,
  CreateBusinessSchema,
  BusinessQuerySchema,
} from '../packages/contracts/src';

console.log('Running Contract Validation Tests (TDD)...');

// 1. Test Negative amount in InitiateWalletTransferSchema
const negativeTransfer = InitiateWalletTransferSchema.safeParse({
  recipientIdentifier: '+251922334455',
  amountMinor: -5000,
  description: 'Negative test',
});
if (negativeTransfer.success) {
  console.error('FAIL: InitiateWalletTransferSchema accepted negative amount -5000');
  process.exit(1);
} else {
  console.log('PASS: InitiateWalletTransferSchema correctly rejected negative amount -5000');
}

// 2. Test Zero amount in TopupWalletSchema
const zeroTopup = TopupWalletSchema.safeParse({
  provider: 'telebirr',
  amountMinor: 0,
});
if (zeroTopup.success) {
  console.error('FAIL: TopupWalletSchema accepted zero amount');
  process.exit(1);
} else {
  console.log('PASS: TopupWalletSchema correctly rejected zero amount');
}

// 3. Test Positive amount in InitiateWalletTransferSchema
const validTransfer = InitiateWalletTransferSchema.safeParse({
  recipientIdentifier: 'HU-8921',
  amountMinor: 125000,
  description: 'Valid transfer',
});
if (!validTransfer.success) {
  console.error('FAIL: InitiateWalletTransferSchema rejected valid positive amount 125000', validTransfer.error);
  process.exit(1);
} else {
  console.log('PASS: InitiateWalletTransferSchema accepted valid positive amount 125000');
}

// 4. Test RecordMealScanSchema exists and validates correctly
const validMealScan = RecordMealScanSchema.safeParse({
  mealPassId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
  mealPeriod: 'breakfast',
  diningHall: 'Main Campus Dining Hall 02',
  scannedDate: '2026-11-21',
});
if (!validMealScan.success) {
  console.error('FAIL: RecordMealScanSchema failed to validate valid scan payload', validMealScan.error);
  process.exit(1);
} else {
  console.log('PASS: RecordMealScanSchema validated correctly');
}

// 5. BusinessTypeEnum contains all 8 expected values
const expectedBusinessTypes = [
  'shop',
  'lounge',
  'supermarket',
  'stationery',
  'laundry',
  'gym',
  'barbershop_male',
  'salon_female',
];
if (
  BusinessTypeEnum.options.length !== expectedBusinessTypes.length ||
  !expectedBusinessTypes.every((t) => BusinessTypeEnum.options.includes(t as any))
) {
  console.error('FAIL: BusinessTypeEnum.options mismatch', BusinessTypeEnum.options);
  process.exit(1);
} else {
  console.log('PASS: BusinessTypeEnum.options contains all 8 expected values');
}

// 6. CreateBusinessSchema omitting type defaults to 'shop'
const createDefaultType = CreateBusinessSchema.safeParse({
  campusId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
  name: 'Campus Bookshop',
});
if (!createDefaultType.success || createDefaultType.data.type !== 'shop') {
  console.error('FAIL: CreateBusinessSchema did not default omitted type to shop', createDefaultType);
  process.exit(1);
} else {
  console.log('PASS: CreateBusinessSchema defaults omitted type to shop');
}

// 7. CreateBusinessSchema with valid type ('lounge') succeeds
const createValidType = CreateBusinessSchema.safeParse({
  campusId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
  name: 'Student Lounge',
  type: 'lounge',
});
if (!createValidType.success || createValidType.data.type !== 'lounge') {
  console.error('FAIL: CreateBusinessSchema rejected valid type lounge', createValidType);
  process.exit(1);
} else {
  console.log('PASS: CreateBusinessSchema accepts valid type lounge');
}

// 8. CreateBusinessSchema with invalid type ('food' or '') fails
for (const badType of ['food', '']) {
  const createBadType = CreateBusinessSchema.safeParse({
    campusId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
    name: 'Bad Type Shop',
    type: badType,
  });
  if (createBadType.success) {
    console.error(`FAIL: CreateBusinessSchema accepted invalid type "${badType}"`);
    process.exit(1);
  }
}
console.log('PASS: CreateBusinessSchema rejects invalid type values ("food", "")');

// 9. BusinessQuerySchema accepts omitted campusId + valid type and rejects invalid type
const queryValid = BusinessQuerySchema.safeParse({ type: 'barbershop_male' });
if (!queryValid.success || queryValid.data.campusId !== undefined || queryValid.data.type !== 'barbershop_male') {
  console.error('FAIL: BusinessQuerySchema failed on omitted campusId + valid type', queryValid);
  process.exit(1);
} else {
  console.log('PASS: BusinessQuerySchema accepts omitted campusId + valid type barbershop_male');
}

const queryInvalid = BusinessQuerySchema.safeParse({ type: 'bogus' });
if (queryInvalid.success) {
  console.error('FAIL: BusinessQuerySchema accepted invalid type bogus');
  process.exit(1);
} else {
  console.log('PASS: BusinessQuerySchema rejects invalid type bogus');
}

console.log('ALL CONTRACT TESTS PASSED! 🚀');
