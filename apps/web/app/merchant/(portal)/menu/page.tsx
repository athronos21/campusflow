'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState, EmptyState } from '@/components/ui/state-views';
import { ProductCard } from '@/components/product-card';
import { ProductForm } from '@/components/product-form';
import { useToast } from '@/components/ui/toast';
import { apiClient, uploadImage } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { resolveMerchantBusinessId, type BusinessSummaryRef } from '@/lib/merchant-helpers';
import { Camera, Loader2, Plus, Utensils } from 'lucide-react';

interface Product {
  id: string;
  name: string;
  description: string | null;
  priceMinor: number | string;
  isAvailable: boolean;
  imageUrl?: string | null;
}

export default function MerchantMenuPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [businessId, setBusinessId] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [updatingPhotoId, setUpdatingPhotoId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function initBusiness() {
      const campuses = await apiClient<{ id: string }[]>('/campuses').catch(() => []);
      const campusId = campuses[0]?.id;
      const bizList = campusId
        ? await apiClient<BusinessSummaryRef[]>(`/businesses?campusId=${campusId}`).catch(() => [])
        : await apiClient<BusinessSummaryRef[]>('/businesses').catch(() => []);
      if (!active) return;
      const resolved = resolveMerchantBusinessId(bizList, user?.id);
      setBusinessId(resolved);
      if (!resolved) setIsLoading(false);
    }
    initBusiness();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const fetchProducts = useCallback(async () => {
    if (!businessId) return;
    try {
      setIsLoading(true);
      const data = await apiClient<Product[]>(`/products?businessId=${businessId}`);
      setProducts(data);
    } catch (err) {
      console.error('Failed to load catalog:', err);
    } finally {
      setIsLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (businessId) fetchProducts();
  }, [businessId, fetchProducts]);

  const handleCreateProduct = async (data: {
    name: string;
    priceMinor: number;
    description: string;
    imageUrl: string;
  }) => {
    if (!businessId) return;
    try {
      setIsSubmitting(true);
      await apiClient(`/products/business/${businessId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: data.name,
          description: data.description || undefined,
          priceMinor: data.priceMinor,
          currency: 'ETB',
          isAvailable: true,
          imageUrl: data.imageUrl,
        }),
      });
      toast({ title: 'Menu item added', variant: 'success' });
      await fetchProducts();
    } catch (err: unknown) {
      toast({
        title: 'Could not add item',
        description: err instanceof Error ? err.message : 'Save failed',
        variant: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggle = async (productId: string, current: boolean) => {
    try {
      await apiClient(`/products/${productId}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !current }),
      });
      toast({
        title: !current ? 'Item marked available' : 'Item marked out of stock',
        variant: 'success',
      });
      await fetchProducts();
    } catch (err: unknown) {
      toast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Could not update availability',
        variant: 'error',
      });
    }
  };

  const handleChangeProductPhoto = async (
    productId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setUpdatingPhotoId(productId);
      const imageUrl = await uploadImage(file);
      await apiClient(`/products/${productId}/photo`, {
        method: 'PATCH',
        body: JSON.stringify({ imageUrl }),
      });
      setBrokenImages((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      toast({ title: 'Item photo updated', variant: 'success' });
      await fetchProducts();
    } catch (err: unknown) {
      toast({
        title: 'Photo update failed',
        description: err instanceof Error ? err.message : 'Could not update item photo',
        variant: 'error',
      });
    } finally {
      setUpdatingPhotoId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menu & Catalog Management"
        description="Control items, student pricing, and live availability for your campus shop."
        action={
          <Button onClick={() => setShowAddModal(true)} disabled={!businessId}>
            <Plus className="w-4 h-4 mr-1.5" /> Add Menu Item
          </Button>
        }
      />

      {isLoading && products.length === 0 ? (
        <LoadingState label="Loading catalog items..." count={2} />
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Utensils className="w-6 h-6" />}
          title="No items in your catalog yet"
          description="Add your foods, beverages, or retail items to start accepting student pre-orders."
          actionLabel={businessId ? 'Add First Item' : 'Register a Campus Shop'}
          actionHref={businessId ? undefined : '/merchant/register'}
          onAction={businessId ? () => setShowAddModal(true) : undefined}
        />
      ) : (
        <div className="space-y-3">
          <div className="text-xs font-semibold text-muted-foreground">
            {products.length} {products.length === 1 ? 'Item' : 'Items'} in Catalog
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
            {products.map((item) => {
              const isUpdatingThisPhoto = updatingPhotoId === item.id;

              return (
                <ProductCard
                  key={item.id}
                  imageUrl={brokenImages[item.id] ? null : item.imageUrl}
                  name={item.name}
                  description={item.description}
                  priceMinor={item.priceMinor}
                  badge={
                    !item.isAvailable ? (
                      <Badge variant="muted" className="bg-card/90">Out of Stock</Badge>
                    ) : undefined
                  }
                  action={
                    <div className="flex items-center gap-1">
                      <input
                        id={`change-photo-${item.id}`}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        disabled={isUpdatingThisPhoto}
                        onChange={(e) => handleChangeProductPhoto(item.id, e)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        disabled={isUpdatingThisPhoto}
                        aria-label={`Change photo for ${item.name}`}
                        onClick={() =>
                          document.getElementById(`change-photo-${item.id}`)?.click()
                        }
                      >
                        {isUpdatingThisPhoto ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant={item.isAvailable ? 'secondary' : 'outline'}
                        size="sm"
                        className="h-8 px-2 text-[11px]"
                        onClick={() => handleToggle(item.id, item.isAvailable)}
                      >
                        {item.isAvailable ? 'Hide' : 'Show'}
                      </Button>
                    </div>
                  }
                />
              );
            })}
          </div>
        </div>
      )}

      <ProductForm
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSubmit={handleCreateProduct}
        isSubmitting={isSubmitting}
      />
    </div>
  );
}
