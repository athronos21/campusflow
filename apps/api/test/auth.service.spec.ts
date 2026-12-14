import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RegisterDto, LoginDto } from '@campusflow/contracts';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaService;

  const mockUser = {
    id: 'user-1',
    email: 'first@haramaya.edu.et',
    phone: '+251911223344',
    displayName: 'First Admin',
    passwordHash: 'hashed-password',
    status: 'active',
    memberships: [
      { campusId: 'campus-1', role: 'campus_admin', status: 'active' },
    ],
  };

  beforeEach(async () => {
    const mockPrisma = {
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },
      campus: {
        findUnique: jest.fn().mockResolvedValue({ id: 'campus-1', isActive: true }),
      },
      refreshToken: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn(async (fn: any) => fn(mockPrisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  describe('register', () => {
    const registerDto: RegisterDto = {
      email: 'new@haramaya.edu.et',
      phone: '+251922334455',
      displayName: 'New User',
      password: 'password123',
      campusId: 'campus-1',
    };

    it('should register a new user successfully', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.user.count as jest.Mock).mockResolvedValue(0);
      (prisma.user.create as jest.Mock).mockResolvedValue(mockUser);
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.register(registerDto);

      expect(result.accessToken).toBeDefined();
      expect(result.refreshToken).toBeDefined();
      expect(result.user.id).toBe(mockUser.id);
      expect(prisma.refreshToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            // Stored hashed, never as the raw bearer token.
            token: expect.stringMatching(/^[a-f0-9]{64}$/),
            userId: mockUser.id,
          }),
        }),
      );
      const storedToken = (prisma.refreshToken.create as jest.Mock).mock.calls[0][0].data.token;
      expect(storedToken).not.toBe(result.refreshToken);
    });

    it('should throw ConflictException if email already exists', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

      await expect(service.register(registerDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw ConflictException if phone already exists', async () => {
      // register() calls findUnique for email, then findUnique for phone
      (prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(null) // email not found
        .mockResolvedValueOnce(mockUser); // phone found -> conflict

      await expect(service.register(registerDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should hash password with bcrypt', async () => {
      const hashSpy = (jest.spyOn(bcrypt, 'hash') as jest.Mock).mockResolvedValue(
        '$2b$10$hashedpasswordhash',
      );
      (prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(null) // email not found
        .mockResolvedValueOnce(null); // phone not found
      (prisma.user.count as jest.Mock).mockResolvedValue(0);
      (prisma.user.create as jest.Mock).mockResolvedValue(mockUser);
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      await service.register(registerDto);

      expect(hashSpy).toHaveBeenCalledWith('password123', expect.any(String));
      hashSpy.mockRestore();
    });
  });

  describe('login', () => {
    const loginDto: LoginDto = {
      identifier: 'first@haramaya.edu.et',
      password: 'password123',
    };

    it('should login successfully and return tokens', async () => {
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(mockUser);
      (jest.spyOn(bcrypt, 'compare') as any).mockResolvedValue(true);
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.login(loginDto);

      expect(result.accessToken).toBeDefined();
      expect(result.refreshToken).toBeDefined();
      expect(result.user.email).toBe(mockUser.email);
      expect(prisma.refreshToken.create).toHaveBeenCalled();
    });

    it('should throw UnauthorizedException for invalid credentials', async () => {
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for wrong password', async () => {
      (prisma.user.findFirst as jest.Mock).mockResolvedValue(mockUser);
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(false as never);

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('refreshTokens', () => {
    it('should rotate refresh token and return new tokens', async () => {
      const storedToken = {
        id: 'rt-1',
        token: 'old-refresh-token',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        revokedAt: null,
        user: mockUser,
      };

      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(storedToken);
      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.refreshToken.create as jest.Mock).mockResolvedValue({});

      const result = await service.refreshTokens('old-refresh-token');

      expect(result.accessToken).toBeDefined();
      expect(result.refreshToken).toBeDefined();
      expect(result.refreshToken).not.toBe('old-refresh-token');
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'rt-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('should throw UnauthorizedException for invalid token', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.refreshTokens('invalid-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for revoked token', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        ...mockUser,
        revokedAt: new Date(),
      });

      await expect(service.refreshTokens('revoked-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException for expired token', async () => {
      (prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        token: 'expired-token',
        userId: 'user-1',
        expiresAt: new Date(Date.now() - 1000),
        revokedAt: null,
        user: mockUser,
      });

      await expect(service.refreshTokens('expired-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('should revoke the refresh token', async () => {
      (prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      const result = await service.logout('some-refresh-token');

      expect(result.success).toBe(true);
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { token: expect.stringMatching(/^[a-f0-9]{64}$/) },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });
});
