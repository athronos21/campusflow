'use client';

import React, { useState } from 'react';
import { Store } from 'lucide-react';
import { resolveMediaUrl } from '@/lib/api-client';
import { formatETB } from '@/lib/utils';
import { cn } from '@/lib/utils';

export interface ProductCardProps {
  imageUrl?: string | null;
  name: string;
  description?: string | null;
  priceMinor: number | string;
  badge?: React.ReactNode;
  /** Bottom-right action slot (add-to-cart controls, call button, etc.) */
  action?: React.ReactNode;
  /** Optional caption under the price (e.g. seller name, dorm) */
  meta?: React.ReactNode;
  className?: string;
}

/**
 * AliExpress-style product card: photo-dominant square tile, bold deal price,
 * compact meta row, action slot. Price & photo only — no invented social proof.
 */
export function ProductCard({
  imageUrl,
  name,
  description,
  priceMinor,
  badge,
  action,
  meta,
  className,
}: ProductCardProps) {
  const [hasError, setHasError] = useState(false);
  const src = resolveMediaUrl(imageUrl);

  return (
    <div
      className={cn(
        'group flex flex-col overflow-hidden rounded-2xl border border-border bg-card card-lift',
        className,
      )}
    >
      <div className="relative aspect-square w-full overflow-hidden bg-muted">
        {src && !hasError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={name}
            loading="lazy"
            onError={() => setHasError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-canopy">
            <Store className="h-10 w-10 text-on-canopy/70" />
          </div>
        )}
        {badge && <div className="absolute left-2 top-2">{badge}</div>}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
          {name}
        </h3>
        {description && (
          <p className="line-clamp-1 text-xs text-muted-foreground">{description}</p>
        )}

        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <div className="min-w-0">
            <div className="font-mono text-lg font-black tabular-nums text-secondary">
              {formatETB(priceMinor)}
            </div>
            {meta && <div className="truncate text-[11px] text-muted-foreground">{meta}</div>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      </div>
    </div>
  );
}
