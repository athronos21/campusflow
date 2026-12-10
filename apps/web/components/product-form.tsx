'use client';

import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Camera, Loader2 } from 'lucide-react';
import { uploadImage } from '@/lib/api-client';

interface ProductFormProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    priceMinor: number;
    description: string;
    imageUrl: string;
  }) => void;
  isSubmitting?: boolean;
}

export function ProductForm({ open, onClose, onSubmit, isSubmitting = false }: ProductFormProps) {
  const [name, setName] = useState('');
  const [priceETB, setPriceETB] = useState('');
  const [description, setDescription] = useState('');
  const [uploadedImageUrl, setUploadedImageUrl] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const url = await uploadImage(file);
      setUploadedImageUrl(url);
    } catch (error) {
      console.error('Image upload failed:', error);
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSubmit = () => {
    if (!name || !priceETB) return;
    
    onSubmit({
      name,
      priceMinor: parseFloat(priceETB) * 100,
      description,
      imageUrl: uploadedImageUrl,
    });

    // Reset form
    setName('');
    setPriceETB('');
    setDescription('');
    setUploadedImageUrl('');
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add New Product</DialogTitle>
          <DialogDescription>
            Add a new product to your menu
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4">
          <div>
            <Label htmlFor="product-name">Product Name</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Product name"
            />
          </div>

          <div>
            <Label htmlFor="product-price">Price (ETB)</Label>
            <Input
              id="product-price"
              type="number"
              value={priceETB}
              onChange={(e) => setPriceETB(e.target.value)}
              placeholder="0.00"
            />
          </div>

          <div>
            <Label htmlFor="product-description">Description</Label>
            <Input
              id="product-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
            />
          </div>

          <div>
            <Label htmlFor="product-image">Product Image</Label>
            <div className="flex items-center gap-2">
              <Input
                id="product-image"
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                disabled={isUploadingPhoto}
              />
              {isUploadingPhoto && <Loader2 className="h-4 w-4 animate-spin" />}
            </div>
            {uploadedImageUrl && (
              <div className="mt-2">
                <img
                  src={uploadedImageUrl}
                  alt="Preview"
                  className="h-32 w-32 object-cover rounded"
                />
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting || !name || !priceETB}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            Add Product
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
