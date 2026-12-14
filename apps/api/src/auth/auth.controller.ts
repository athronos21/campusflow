import { Controller, Post, Get, Body, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RegisterDto, RegisterSchema, LoginDto, LoginSchema } from '@campusflow/contracts';
import { z } from 'zod';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { RateLimit } from '../common/decorators/rate-limit.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';

const RefreshTokenBodySchema = z.object({
  refreshToken: z.string().min(32, 'A valid refresh token is required').max(512),
});

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @RateLimit({ max: 3, windowSeconds: 60, keyGenerator: 'ip' })
  @ApiOperation({ summary: 'Register a new account (first user becomes system admin)' })
  @ApiResponse({ status: 201, description: 'User successfully registered.' })
  async register(@Body(new ZodValidationPipe(RegisterSchema)) dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ max: 5, windowSeconds: 60, keyGenerator: 'ip' })
  @ApiOperation({ summary: 'Login with email or phone' })
  @ApiResponse({ status: 200, description: 'JWT tokens generated.' })
  async login(@Body(new ZodValidationPipe(LoginSchema)) dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ max: 10, windowSeconds: 60, keyGenerator: 'ip+user' })
  @ApiOperation({ summary: 'Refresh access token using a valid refresh token' })
  @ApiResponse({ status: 200, description: 'New access and refresh tokens generated.' })
  async refresh(@Body(new ZodValidationPipe(RefreshTokenBodySchema)) body: { refreshToken: string }) {
    return this.authService.refreshTokens(body.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ max: 10, windowSeconds: 60, keyGenerator: 'ip+user' })
  @ApiOperation({ summary: 'Revoke a refresh token (logout)' })
  @ApiResponse({ status: 200, description: 'Refresh token revoked.' })
  async logout(@Body(new ZodValidationPipe(RefreshTokenBodySchema)) body: { refreshToken: string }) {
    return this.authService.logout(body.refreshToken);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user profile and active roles' })
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.id);
  }
}
