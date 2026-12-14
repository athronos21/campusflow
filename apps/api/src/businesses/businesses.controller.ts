import { BadRequestException, Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BusinessesService } from './businesses.service';
import { BusinessQuerySchema, CreateBusinessSchema } from '@campusflow/contracts';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { assertCampusAccess } from '../common/authz/campus-access';

@ApiTags('Businesses & Directory')
@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businessesService: BusinessesService) {}

  @Get()
  @ApiOperation({ summary: 'List or search verified campus businesses' })
  async getBusinesses(@Query() query: Record<string, unknown>) {
    const parsed = BusinessQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((i) => i.message).join('; '));
    }
    return this.businessesService.findAll(parsed.data);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get business details and product catalog' })
  async getBusiness(@Param('id') id: string) {
    return this.businessesService.findOne(id);
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Register a new campus business (pending verification)' })
  async registerBusiness(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: unknown,
  ) {
    const parsed = CreateBusinessSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((i) => i.message).join('; '));
    }
    assertCampusAccess(user, parsed.data.campusId);
    return this.businessesService.register(user.id, parsed.data);
  }
}
