'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingState, EmptyState } from '@/components/ui/state-views';
import { apiClient, resolveMediaUrl } from '@/lib/api-client';
import { MERCHANT_TYPES, getMerchantType } from '@/lib/merchant-categories';
import {
  Megaphone,
  MapPin,
  Search,
  CheckCircle2,
  ChevronRight,
  Store,
} from 'lucide-react';

interface Product {
  id: string;
  name: string;
  priceMinor: number | string;
  imageUrl?: string | null;
}

function ProductPhotoTile({ product }: { product: Product }) {
  const [hasError, setHasError] = useState(false);
  const src = resolveMediaUrl(product.imageUrl);

  return (
    <div
      title={product.name}
      className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-muted"
    >
      {src && !hasError ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={product.name}
          loading="lazy"
          onError={() => setHasError(true)}
          className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-canopy text-on-canopy/70">
          <Store className="h-6 w-6" />
        </div>
      )}
    </div>
  );
}

interface Business {
  id: string;
  campusId: string;
  name: string;
  description: string | null;
  status: string;
  type: string;
  products: Product[];
}

interface Campus {
  id: string;
  name: string;
  slug: string;
  city: string;
}

interface Announcement {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

function DirectoryContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const rawType = searchParams.get('type');
  const initialType =
    rawType && MERCHANT_TYPES.some((t) => t.id === rawType) ? rawType : 'all';

  const requestSeqRef = useRef(0);

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [selectedCampus, setSelectedCampus] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>(initialType);
  const [search, setSearch] = useState<string>(initialQuery);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setSearch(searchParams.get('q') || '');
  }, [searchParams]);

  const loadBusinesses = useCallback(async (campusId: string, type: string = 'all') => {
    const seq = ++requestSeqRef.current;
    try {
      setIsLoading(true);
      setLoadError(null);
      const url =
        type === 'all'
          ? `/businesses?campusId=${campusId}`
          : `/businesses?campusId=${campusId}&type=${type}`;
      const bizData = await apiClient<Business[]>(url);
      if (seq !== requestSeqRef.current) return;
      setBusinesses(bizData);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setLoadError(err instanceof Error ? err.message : 'Unable to load shops for this campus');
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const campusData = await apiClient<Campus[]>('/campuses');
      setCampuses(campusData);

      const activeCampus = campusData[0]?.id || '';
      setSelectedCampus(activeCampus);
      setSelectedCategory(initialType);

      if (activeCampus) {
        const [, annData] = await Promise.all([
          loadBusinesses(activeCampus, initialType),
          apiClient<Announcement[]>(`/announcements?campusId=${activeCampus}`).catch(() => []),
        ]);
        setAnnouncements(annData);
      } else {
        setIsLoading(false);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach campus directory API');
      setIsLoading(false);
    }
  }, [loadBusinesses, initialType]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const handleCampusChange = async (campusId: string) => {
    setSelectedCampus(campusId);
    const [, annData] = await Promise.all([
      loadBusinesses(campusId, selectedCategory),
      apiClient<Announcement[]>(`/announcements?campusId=${campusId}`).catch(() => []),
    ]);
    setAnnouncements(annData);
  };

  const handleCategoryChange = (categoryId: string) => {
    setSelectedCategory(categoryId);
    if (selectedCampus) {
      loadBusinesses(selectedCampus, categoryId);
    }
  };

  const filteredBusinesses = businesses.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.name.toLowerCase().includes(q) ||
      (b.description && b.description.toLowerCase().includes(q)) ||
      (b.products && b.products.some((p) => p.name.toLowerCase().includes(q)))
    );
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campus Directory & Shops"
        description="Verified cafeterias, printing centers, and campus supply stores across Haramaya University."
        badge={<Badge variant="success">Haramaya Pilot</Badge>}
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/merchant/register">
              <Store className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Register a Shop
            </Link>
          </Button>
        }
      />

      {announcements.length > 0 && (
        <div className="p-4 bg-primary-50/70 border border-primary/25 rounded-xl flex items-start gap-3">
          <Megaphone className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <Badge variant="default">Campus Notice</Badge>
              <span className="text-xs text-muted-foreground">
                {new Date(announcements[0].createdAt).toLocaleDateString()}
              </span>
            </div>
            <h2 className="font-display font-bold text-foreground text-sm mt-1">{announcements[0].title}</h2>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{announcements[0].body}</p>
          </div>
        </div>
      )}

      {/* Search & Campus Filter Bar */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          {campuses.length > 0 && (
            <select
              aria-label="Filter by campus"
              value={selectedCampus}
              onChange={(e) => handleCampusChange(e.target.value)}
              className="h-11 px-3.5 rounded-lg border border-input text-sm font-semibold bg-card text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <div className="relative flex-1 flex items-center">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 pointer-events-none" />
            <Input
              id="directory-search"
              name="q"
              type="text"
              placeholder="Search food, coffee, thesis printing, stationery, electronics..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {[
            { id: 'all', label: 'All Merchants', icon: null },
            ...MERCHANT_TYPES.map((t) => ({ id: t.id, label: t.label, icon: t.icon })),
          ].map((cat) => {
            const Icon = cat.icon;
            const active = selectedCategory === cat.id;
            return (
              <Button
                key={cat.id}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleCategoryChange(cat.id)}
                className="rounded-full min-h-[44px] min-w-[44px]"
              >
                {Icon && <Icon className="w-3.5 h-3.5 mr-1.5" />}
                {cat.label}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Business Grid */}
      {isLoading ? (
        <LoadingState label="Loading verified campus shops..." count={4} />
      ) : loadError ? (
        <EmptyState
          icon={<Store className="w-5 h-5 text-destructive" />}
          title="Could not load campus directory"
          description={loadError}
          actionLabel="Retry"
          onAction={
            selectedCampus
              ? () => loadBusinesses(selectedCampus, selectedCategory)
              : loadInitialData
          }
        />
      ) : filteredBusinesses.length === 0 ? (
        <EmptyState
          icon={<Store className="w-5 h-5" />}
          title="No verified shops match your filter"
          description="Try clearing your search term or switching back to all merchant categories."
          actionLabel="Reset Filters"
          onAction={() => {
            setSearch('');
            handleCategoryChange('all');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-5">
          {filteredBusinesses.map((b) => {
            const typeConfig = getMerchantType(b.type);
            const TypeIcon = typeConfig.icon;
            return (
              <Card
                key={b.id}
                className="flex flex-col justify-between p-5 sm:p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="space-y-1.5 min-w-0">
                      <h2 className="font-display font-bold text-lg text-foreground">{b.name}</h2>
                      <Badge className={`${typeConfig.color} border`}>
                        <TypeIcon className="w-3 h-3 mr-1" />
                        {typeConfig.label}
                      </Badge>
                    </div>
                    <Badge variant="success" className="shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> VERIFIED
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
                    {b.description || 'Verified campus partner providing student meals, beverages, and supplies.'}
                  </p>

                  {b.products && b.products.length > 0 && (
                    <div className="mb-4 pt-3 border-t border-border">
                      <span className="text-[11px] font-semibold text-muted-foreground block mb-2">
                        Popular Items
                      </span>
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {b.products.slice(0, 8).map((p) => (
                          <ProductPhotoTile key={p.id} product={p} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-border flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground font-medium">
                    <MapPin className="w-3.5 h-3.5" /> Main Campus &bull; Bate
                  </span>
                  <Button size="sm" asChild>
                    <Link href={`/shop/${b.id}`} className="inline-flex items-center gap-1">
                      View Menu <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function DirectoryPage() {
  return (
    <AppShell maxWidth="6xl">
      <Suspense fallback={<LoadingState label="Loading directory..." count={4} />}>
        <DirectoryContent />
      </Suspense>
    </AppShell>
  );
}
