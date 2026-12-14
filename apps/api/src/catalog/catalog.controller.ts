import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { CreateProductDto, CreateProductSchema, ProductQueryDto, UpdateProductPhotoDto, UpdateProductPhotoSchema } from '@campusflow/contracts';
import { z } from 'zod';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';

const AvailabilityBodySchema = z.object({
  isAvailable: z.boolean(),
});

@ApiTags('Catalog & Products')
@Controller('products')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  @ApiOperation({ summary: 'Search and filter active products in campus catalog' })
  async getProducts(@Query() query: ProductQueryDto) {
    const products = await this.catalogService.findProducts(query);
    return products.map((p) => ({
      ...p,
      priceMinor: Number(p.priceMinor),
    }));
  }

  @Post('business/:businessId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Create a new product listing for a merchant' })
  async createProduct(
    @Param('businessId') businessId: string,
    @Body(new ZodValidationPipe(CreateProductSchema)) dto: CreateProductDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const product = await this.catalogService.createProduct(businessId, dto, user.id, user.roles);
    return {
      ...product,
      priceMinor: Number(product.priceMinor),
    };
  }

  @Patch(':id/availability')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Toggle product stock availability' })
  async toggleAvailability(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AvailabilityBodySchema)) body: { isAvailable: boolean },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const product = await this.catalogService.toggleAvailability(id, body.isAvailable, user.id, user.roles);
    return {
      ...product,
      priceMinor: Number(product.priceMinor),
    };
  }

  @Patch(':id/photo')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Update product photo URL' })
  async updatePhoto(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateProductPhotoSchema)) dto: UpdateProductPhotoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const product = await this.catalogService.updatePhoto(id, dto.imageUrl, user.id, user.roles);
    return {
      ...product,
      priceMinor: Number(product.priceMinor),
    };
  }
}
