import { Test, TestingModule } from '@nestjs/testing';
import { WalletService } from '../src/wallet/wallet.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

describe('WalletService', () => {
  let service: WalletService;
  let prisma: PrismaService;

  const senderWallet = {
    id: 'wallet-1',
    userId: 'user-1',
    campusId: 'campus-1',
    walletType: 'student',
    currency: 'ETB',
    balanceMinor: BigInt(100000),
    status: 'active',
    version: 1,
  };

  const recipientUser = {
    id: 'user-2',
    displayName: 'Recipient User',
    phone: '+251922334455',
    studentProfile: { studentIdNumber: 'HU-12345' },
  };

  const recipientWallet = {
    id: 'wallet-2',
    userId: 'user-2',
    campusId: 'campus-1',
    walletType: 'student',
    currency: 'ETB',
    balanceMinor: BigInt(50000),
    status: 'active',
    version: 1,
  };

  beforeEach(async () => {
    const mockPrisma = {
      wallet: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
      },
      walletTransaction: {
        create: jest.fn(),
      },
      campusMembership: {
        findFirst: jest.fn(),
      },
      campus: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WalletService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<WalletService>(WalletService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  describe('getMyWallet', () => {
    it('should return existing wallet with entries', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue({
        ...senderWallet,
        entries: [],
      });

      const result = await service.getMyWallet('user-1');

      expect(result.balanceMinor).toBe('100000');
      expect(result.userId).toBe('user-1');
      expect(result.status).toBe('active');
    });

    it('should create wallet if none exists', async () => {
      // Override findUnique to return null for this test
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValueOnce(null);
      (prisma.campusMembership.findFirst as jest.Mock).mockResolvedValue({
        campusId: 'campus-1',
      });
      (prisma.wallet.create as jest.Mock).mockResolvedValue({
        id: 'wallet-new',
        userId: 'user-1',
        campusId: 'campus-1',
        walletType: 'student',
        currency: 'ETB',
        balanceMinor: BigInt(0),
        status: 'active',
        version: 1,
        entries: [],
      });

      const result = await service.getMyWallet('user-1');

      expect(result.balanceMinor).toBe('0');
      expect(prisma.wallet.create).toHaveBeenCalled();
    });

    it('should throw NotFoundException if no campus found', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.campusMembership.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.campus.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.getMyWallet('user-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('transfer', () => {
    const dto = {
      recipientIdentifier: '+251922334455',
      amountMinor: '5000',
      description: 'P2P Transfer',
    };

    it('should execute a successful P2P transfer with double-entry ledger', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(recipientUser);
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValueOnce(
        senderWallet,
      );
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(recipientWallet);
      (prisma.wallet.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.wallet.update as jest.Mock).mockResolvedValue({});
      (prisma.walletTransaction.create as jest.Mock).mockResolvedValue({
        id: 'tx-1',
        referenceNumber: 'TXN-123',
        createdAt: new Date(),
      });

      const result = await service.transfer('user-1', dto as any);

      expect(result.success).toBe(true);
      expect(result.referenceNumber).toBeDefined();
      expect(result.senderBalanceAfter).toBe('95000');
      expect(prisma.wallet.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: senderWallet.id,
            version: senderWallet.version,
            balanceMinor: { gte: BigInt(5000) },
          }),
        }),
      );
    });

    it('should throw BadRequestException for insufficient balance', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue({
        ...senderWallet,
        balanceMinor: BigInt(1000),
      });

      await expect(
        service.transfer('user-1', { ...dto, amountMinor: '5000' } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if recipient not found', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.transfer('user-1', dto as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException for self-transfer', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue({
        ...recipientUser,
        id: 'user-1',
      });

      await expect(
        service.transfer('user-1', dto as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if sender wallet is not active', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue({
        ...senderWallet,
        status: 'frozen',
      });

      await expect(
        service.transfer('user-1', dto as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException on concurrent transaction conflict', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(senderWallet);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(recipientUser);
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(recipientWallet);
      (prisma.wallet.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      await expect(
        service.transfer('user-1', dto as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('topup', () => {
    const dto = {
      provider: 'telebirr',
      amountMinor: '5000',
    };

    const treasuryWallet = {
      id: 'wallet-treasury',
      campusId: 'campus-1',
      walletType: 'campus_treasury',
      currency: 'ETB',
      balanceMinor: BigInt(500000000),
      status: 'active',
      version: 1,
    };

    it('should allow admin to top up a wallet', async () => {
      const userWallet = { ...senderWallet, userId: 'user-1' };

      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(userWallet);
      (prisma.wallet.findFirst as jest.Mock).mockResolvedValue(treasuryWallet);
      (prisma.wallet.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.walletTransaction.create as jest.Mock).mockResolvedValue({
        id: 'tx-2',
        referenceNumber: 'TOPUP-123',
        completedAt: new Date(),
      });

      const result = await service.topup('user-1', dto as any, [
        'campus_admin',
      ]);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('telebirr');
      expect(result.balanceMinor).toBe('105000');
    });

    it('should reject non-admin top-up attempts', async () => {
      await expect(
        service.topup('user-1', dto as any, ['student']),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if user wallet not found', async () => {
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.topup('user-1', dto as any, ['campus_admin']),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if treasury has insufficient balance', async () => {
      const userWallet = { ...senderWallet, userId: 'user-1' };
      (prisma.wallet.findUnique as jest.Mock).mockResolvedValue(userWallet);
      (prisma.wallet.findFirst as jest.Mock).mockResolvedValue({
        ...treasuryWallet,
        balanceMinor: BigInt(1000),
      });

      await expect(
        service.topup('user-1', { ...dto, amountMinor: '5000' } as any, [
          'campus_admin',
        ]),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
