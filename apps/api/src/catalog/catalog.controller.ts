import { BadRequestException, Controller, Get, Post, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { CreateProductDto, CreateProductSchema, ProductQueryDto, UpdateProductPhotoDto, UpdateProductPhotoSchema } from '@campusflow/contracts';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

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
    @Body() dto: CreateProductDto,
  ) {
    const parsed = CreateProductSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((i) => i.message).join('; '));
    }
    const product = await this.catalogService.createProduct(businessId, parsed.data);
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
    @Body('isAvailable') isAvailable: boolean,
  ) {
    const product = await this.catalogService.toggleAvailability(id, isAvailable);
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
    @Body() dto: UpdateProductPhotoDto,
  ) {
    const parsed = UpdateProductPhotoSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((i) => i.message).join('; '));
    }
    const product = await this.catalogService.updatePhoto(id, parsed.data.imageUrl);
    return {
      ...product,
      priceMinor: Number(product.priceMinor),
    };
  }
}
