import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto, ProductQueryDto } from '@campusflow/contracts';

function serializeProduct(product: any) {
  if (!product) return product;
  return {
    ...product,
    priceMinor: Number(product.priceMinor),
  };
}

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * AUTHORIZATION: only the business owner, its staff, or a campus admin may
   * manage a business's catalog. Without this any authenticated user could
   * add products to (or take products offline for) another merchant.
   */
  private async assertBusinessAccess(businessId: string, requestingUserId: string, userRoles: string[]) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: { staff: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found');
    }
    const allowed =
      business.ownerId === requestingUserId ||
      business.staff.some((member) => member.userId === requestingUserId) ||
      userRoles.includes('campus_admin');
    if (!allowed) {
      throw new ForbiddenException('Not authorized to manage this business');
    }
    return business;
  }

  private async assertProductAccess(productId: string, requestingUserId: string, userRoles: string[]) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { business: { include: { staff: true } } },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    const allowed =
      product.business.ownerId === requestingUserId ||
      product.business.staff.some((member) => member.userId === requestingUserId) ||
      userRoles.includes('campus_admin');
    if (!allowed) {
      throw new ForbiddenException('Not authorized to manage this product');
    }
    return product;
  }

  async findProducts(query: ProductQueryDto) {
    const products = await this.prisma.product.findMany({
      where: {
        ...(query.businessId ? { businessId: query.businessId } : {}),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { description: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        category: true,
        business: {
          select: { id: true, name: true, campusId: true },
        },
      },
      take: query.limit || 50,
      orderBy: { createdAt: 'desc' },
    });

    return products.map(serializeProduct);
  }

  async createProduct(businessId: string, dto: CreateProductDto, requestingUserId: string, userRoles: string[] = []) {
    await this.assertBusinessAccess(businessId, requestingUserId, userRoles);
    const product = await this.prisma.product.create({
      data: {
        businessId,
        categoryId: dto.categoryId,
        name: dto.name,
        description: dto.description,
        imageUrl: dto.imageUrl,
        priceMinor: BigInt(dto.priceMinor),
        currency: dto.currency || 'ETB',
        stockQuantity: dto.stockQuantity,
        isAvailable: dto.isAvailable ?? true,
      },
    });

    return serializeProduct(product);
  }

  async toggleAvailability(id: string, isAvailable: boolean, requestingUserId: string, userRoles: string[] = []) {
    await this.assertProductAccess(id, requestingUserId, userRoles);
    const product = await this.prisma.product.update({
      where: { id },
      data: { isAvailable },
    });

    return serializeProduct(product);
  }

  async updatePhoto(id: string, imageUrl: string, requestingUserId: string, userRoles: string[] = []) {
    await this.assertProductAccess(id, requestingUserId, userRoles);
    const product = await this.prisma.product.update({
      where: { id },
      data: { imageUrl },
    });

    return serializeProduct(product);
  }
}
