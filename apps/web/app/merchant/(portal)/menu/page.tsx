'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { LoadingState, EmptyState } from '@/components/ui/state-views';
import { useToast } from '@/components/ui/toast';
import { formatETB } from '@/lib/utils';
import { apiClient, resolveMediaUrl, uploadImage } from '@/lib/api-client';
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
  const [newName, setNewName] = useState<string>('');
  const [newPriceETB, setNewPriceETB] = useState<string>('');
  const [newDescription, setNewDescription] = useState<string>('');
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<boolean>(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [updatingPhotoId, setUpdatingPhotoId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const resetAddForm = () => {
    setNewName('');
    setNewPriceETB('');
    setNewDescription('');
    setUploadedImageUrl('');
    setPreviewError(false);
    setIsUploadingPhoto(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAddModalOpenChange = (open: boolean) => {
    setShowAddModal(open);
    if (!open) {
      resetAddForm();
    }
  };

  const handleAddPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingPhoto(true);
      setPreviewError(false);
      const url = await uploadImage(file);
      setUploadedImageUrl(url);
    } catch (err: unknown) {
      toast({
        title: 'Photo upload failed',
        description: err instanceof Error ? err.message : 'Could not upload image',
        variant: 'error',
      });
      setUploadedImageUrl('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } finally {
      setIsUploadingPhoto(false);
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) return;
    if (!uploadedImageUrl) {
      toast({
        title: 'Item photo required',
        description: 'Please upload a photo before adding this menu item.',
        variant: 'error',
      });
      return;
    }
    try {
      setIsSubmitting(true);
      const priceMinor = Math.round(parseFloat(newPriceETB) * 100);

      await apiClient(`/products/business/${businessId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          description: newDescription || undefined,
          priceMinor,
          currency: 'ETB',
          isAvailable: true,
          imageUrl: uploadedImageUrl,
        }),
      });

      resetAddForm();
      setShowAddModal(false);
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

          {products.map((item) => {
            const resolvedThumb = resolveMediaUrl(item.imageUrl);
            const showThumb = Boolean(resolvedThumb) && !brokenImages[item.id];
            const isUpdatingThisPhoto = updatingPhotoId === item.id;

            return (
              <Card key={item.id} className="p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden bg-muted border border-border shrink-0 flex items-center justify-center">
                      {showThumb ? (
                        <img
                          src={resolvedThumb!}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                          }
                        />
                      ) : (
                        <Utensils className="w-6 h-6 text-muted-foreground" />
                      )}
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display font-bold text-foreground text-base">{item.name}</h2>
                        <Badge variant={item.isAvailable ? 'success' : 'muted'}>
                          {item.isAvailable ? 'AVAILABLE' : 'OUT OF STOCK'}
                        </Badge>
                      </div>
                      {item.description && (
                        <p className="text-xs text-muted-foreground">{item.description}</p>
                      )}
                      <div className="font-mono text-base font-black text-foreground pt-1 tabular-nums">
                        {formatETB(item.priceMinor)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                      size="sm"
                      disabled={isUpdatingThisPhoto}
                      onClick={() =>
                        document.getElementById(`change-photo-${item.id}`)?.click()
                      }
                    >
                      {isUpdatingThisPhoto ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          Uploading...
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5 mr-1.5" />
                          Change Photo
                        </>
                      )}
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggle(item.id, item.isAvailable)}
                      className={
                        item.isAvailable
                          ? 'text-amber-800 border-amber-200 hover:bg-amber-50'
                          : 'text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                      }
                    >
                      {item.isAvailable ? 'Mark Out of Stock' : 'Mark Available'}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={showAddModal} onOpenChange={handleAddModalOpenChange}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add New Menu Item</DialogTitle>
            <DialogDescription>
              Create a new product listing in your campus catalog.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="menu-name" className="text-xs font-semibold">Item Name</Label>
              <Input
                id="menu-name"
                type="text"
                required
                placeholder="e.g. Sambusa (Meat / Lentil)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="menu-price" className="text-xs font-semibold">Price (ETB)</Label>
              <Input
                id="menu-price"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="e.g. 25.00"
                value={newPriceETB}
                onChange={(e) => setNewPriceETB(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="menu-desc" className="text-xs font-semibold">Description (Optional)</Label>
              <Input
                id="menu-desc"
                type="text"
                placeholder="e.g. Freshly fried crispy pastry snack"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="menu-photo" className="text-xs font-semibold">Item Photo *</Label>
              <Input
                ref={fileInputRef}
                id="menu-photo"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                disabled={isUploadingPhoto || isSubmitting}
                onChange={handleAddPhotoChange}
              />
              {isUploadingPhoto && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading photo...</span>
                </div>
              )}
              {uploadedImageUrl && !isUploadingPhoto && (
                <div className="flex items-center gap-3 pt-1">
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-muted border border-border shrink-0 flex items-center justify-center">
                    {!previewError && resolveMediaUrl(uploadedImageUrl) ? (
                      <img
                        src={resolveMediaUrl(uploadedImageUrl)!}
                        alt="Item preview"
                        className="w-full h-full object-cover"
                        onError={() => setPreviewError(true)}
                      />
                    ) : (
                      <Utensils className="w-5 h-5 text-muted-foreground" />
                    )}
                  </div>
                  <span className="text-xs text-emerald-700 font-medium">
                    Photo uploaded and ready
                  </span>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleAddModalOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!uploadedImageUrl || isUploadingPhoto || isSubmitting}
              >
                {isSubmitting ? 'Saving...' : 'Add Item'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
