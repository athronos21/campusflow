'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TicketStub } from '@/components/ui/ticket-stub';
import { LoadingState, EmptyState } from '@/components/ui/state-views';
import { ProductCard } from '@/components/product-card';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth-context';
import { apiClient, resolveMediaUrl } from '@/lib/api-client';
import { formatETB } from '@/lib/utils';
import { hasStudentAccess, hasMerchantAccess, hasAdminAccess, getPrimaryRoleLabel } from '@/lib/roles';
import { getMerchantType } from '@/lib/merchant-categories';
import {
  Bus,
  Coffee,
  Store,
  ChevronRight,
  PhoneCall,
  CreditCard,
  ArrowRight,
  GraduationCap,
  Copy,
  LogIn,
  Image as ImageIcon,
  Tag,
  BookOpen,
  Calendar,
  Home,
  Wrench,
  ShieldCheck,
  Users,
  ShoppingBag,
} from 'lucide-react';
import { ServiceConstellation, HappeningNowStrip } from '@/components/hero-band';

interface TripSummary {
  id: string;
  vehicleType: string;
  departureTime: string;
  availableSeats: number;
  priceMinor: number | string;
  operator?: { name: string };
  route: {
    origin: string;
    destination: string;
    departureStation?: string;
    estimatedDurationMin?: number;
  };
}

interface BusinessSummary {
  id: string;
  name: string;
  description: string | null;
  type?: string;
  imageUrl?: string | null;
  products?: BusinessProduct[];
}

interface ProductSummary {
  id: string;
  name: string;
  priceMinor: number | string;
  imageUrl?: string | null;
  business?: { id: string; name: string };
}

interface BusinessProduct {
  id: string;
  name: string;
  priceMinor: number | string;
  imageUrl?: string | null;
}

interface AnnouncementSummary {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

interface StudentMe {
  studentIdNumber?: string;
  department?: string;
  yearOfStudy?: number;
}

interface WalletMe {
  balanceMinor?: number | string;
  currency?: string;
}

export default function HomePage() {
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [businesses, setBusinesses] = useState<BusinessSummary[]>([]);
  const [trendingProducts, setTrendingProducts] = useState<ProductSummary[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementSummary[]>([]);
  const [studentProfile, setStudentProfile] = useState<StudentMe | null>(null);
  const [wallet, setWallet] = useState<WalletMe | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [tripsFailed, setTripsFailed] = useState(false);
  const [bizFailed, setBizFailed] = useState(false);
  const [stats, setStats] = useState({ merchants: 0, students: 0, orders: 0 });

  useEffect(() => {
    let active = true;

    async function loadPulse() {
      setIsLoading(true);
      try {
        const [campusesRes, tripsRes, bizRes, productsRes, usersRes, ordersRes] = await Promise.allSettled([
          apiClient<{ id: string }[]>('/campuses'),
          apiClient<TripSummary[]>('/transport/trips'),
          apiClient<BusinessSummary[]>('/businesses'),
          apiClient<ProductSummary[]>('/products'),
          apiClient<{ id: string; roles: string[] }[]>('/users'),
          apiClient<{ id: string }[]>('/orders'),
        ]);

        if (!active) return;

        setTripsFailed(tripsRes.status === 'rejected');
        setBizFailed(bizRes.status === 'rejected');

        if (tripsRes.status === 'fulfilled') {
          setTrips(tripsRes.value.slice(0, 3));
        }

        if (bizRes.status === 'fulfilled') {
          setBusinesses(bizRes.value.slice(0, 4));
        }

        if (productsRes.status === 'fulfilled') {
          setTrendingProducts(productsRes.value.slice(0, 8));
        }

        // Calculate stats from real data
        const merchantCount = bizRes.status === 'fulfilled' ? bizRes.value.length : 0;
        const studentCount = usersRes.status === 'fulfilled'
          ? usersRes.value.filter(u => u.roles.includes('student')).length
          : 0;
        const orderCount = ordersRes.status === 'fulfilled' ? ordersRes.value.length : 0;

        setStats({
          merchants: merchantCount,
          students: studentCount,
          orders: orderCount,
        });

        if (campusesRes.status === 'fulfilled' && campusesRes.value.length > 0) {
          const campusId = campusesRes.value[0].id;
          const ann = await apiClient<AnnouncementSummary[]>(`/announcements?campusId=${campusId}`).catch(() => []);
          if (active) setAnnouncements(ann.slice(0, 1));
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadPulse();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setStudentProfile(null);
      setWallet(null);
      return;
    }
    if (hasStudentAccess(user.roles)) {
      apiClient<StudentMe>('/student/me').then(setStudentProfile).catch(() => null);
    } else {
      setStudentProfile(null);
    }
    apiClient<WalletMe>('/wallet/me').then(setWallet).catch(() => null);
  }, [user]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    router.push(q ? `/directory?q=${encodeURIComponent(q)}` : '/directory');
  };

  const copyCredentials = async (label: string, email: string) => {
    try {
      await navigator.clipboard.writeText(`${email}\npassword123`);
      toast({
        title: `${label} credentials copied`,
        description: `${email} (password: password123)`,
        variant: 'success',
      });
    } catch {
      toast({
        title: 'Copy unavailable',
        description: `Use ${email} / password123 on Sign In.`,
        variant: 'warning',
      });
    }
  };

  // Product mini-item component with local image error state
  function ProductMiniItem({ item, shopId }: { item: BusinessProduct; shopId: string }) {
    const itemSrc = item.imageUrl ? resolveMediaUrl(item.imageUrl) : null;
    const [itemImgFailed, setItemImgFailed] = React.useState(false);
    const showItemImage = itemSrc && !itemImgFailed;

    return (
      <Link
        href={`/shop/${shopId}`}
        className="relative aspect-square rounded-lg bg-muted/50 overflow-hidden group/item hover:ring-2 hover:ring-primary/50 transition-all duration-200"
      >
        {showItemImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={itemSrc}
            alt={item.name}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover/item:scale-110"
            onError={() => setItemImgFailed(true)}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-muted">
            <ImageIcon className="h-4 w-4 text-muted-foreground/50" />
          </div>
        )}
        {/* Price overlay */}
        <div className="absolute bottom-0 left-0 right-0 bg-black/60 backdrop-blur-sm px-1.5 py-0.5">
          <span className="block text-[10px] font-bold text-amber-400">
            {formatETB(item.priceMinor)}
          </span>
        </div>
      </Link>
    );
  }

  // Merchant card component
  function MerchantCard({ biz }: { biz: BusinessSummary }) {
    return (
      <div className="rounded-xl border border-border bg-card overflow-hidden hover:border-primary/40 hover:shadow-lg hover:-translate-y-1 transition-all duration-300 group cursor-pointer">
        {/* HEADER: Name */}
        <div className="bg-gradient-to-r from-canopy to-secondary/20 px-4 py-3 border-b border-border">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base text-foreground leading-tight line-clamp-1">
              {biz.name}
            </h3>
            {/* Verification badge */}
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-green-500 text-white shadow-sm">
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
          </div>
        </div>

        {/* BODY: Photos and description */}
        <div className="p-4 space-y-3">
          {/* Product photos */}
          {biz.products && biz.products.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {biz.products.slice(0, 3).map((item) => (
                <ProductMiniItem key={item.id} item={item} shopId={biz.id} />
              ))}
            </div>
          )}

          {/* Description */}
          <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
            {biz.description || 'Verified Haramaya campus merchant serving student meals and essentials.'}
          </p>
        </div>

        {/* FOOTER: Type of service */}
        <div className="px-4 py-3 bg-muted/30 border-t border-border flex items-center justify-between">
          {biz.type && (() => {
            const tc = getMerchantType(biz.type);
            return (
              <Badge className={`${tc.color} border text-[10px] px-2 py-0.5`}>
                {tc.label}
              </Badge>
            );
          })()}
          <Button asChild size="sm" className="h-7 text-xs px-3 hover:bg-primary/90">
            <Link href={`/shop/${biz.id}`}>View Menu</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Stats hero banner */}
        <div className="bg-gradient-to-r from-canopy to-secondary/20 rounded-2xl border border-border p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            {/* Left: Branding and search */}
            <div className="space-y-4">
              <h1 className="font-display text-3xl sm:text-4xl font-black text-foreground">
                CampusFlow
              </h1>
              <p className="text-base sm:text-lg text-muted-foreground">
                Your campus super-app for Haramaya University
              </p>
              <form onSubmit={handleSearch} className="flex gap-2 sm:max-w-md">
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchQuery(e.target.value)}
                  placeholder="Search cafeterias, shuttles..."
                  className="flex-1"
                />
                <Button type="submit">Search</Button>
              </form>
            </div>

            {/* Right: Stats cards */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-card/50 backdrop-blur-sm rounded-xl border border-border p-4 text-center">
                <div className="flex items-center justify-center w-10 h-10 mx-auto mb-2 rounded-lg bg-primary/10 text-primary">
                  <Store className="h-5 w-5" />
                </div>
                <div className="font-display text-2xl font-black text-foreground">{stats.merchants}</div>
                <div className="text-xs text-muted-foreground">Merchants</div>
              </div>
              <div className="bg-card/50 backdrop-blur-sm rounded-xl border border-border p-4 text-center">
                <div className="flex items-center justify-center w-10 h-10 mx-auto mb-2 rounded-lg bg-secondary/10 text-secondary">
                  <Users className="h-5 w-5" />
                </div>
                <div className="font-display text-2xl font-black text-foreground">{stats.students}</div>
                <div className="text-xs text-muted-foreground">Students</div>
              </div>
              <div className="bg-card/50 backdrop-blur-sm rounded-xl border border-border p-4 text-center">
                <div className="flex items-center justify-center w-10 h-10 mx-auto mb-2 rounded-lg bg-amber-500/10 text-amber-600">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <div className="font-display text-2xl font-black text-foreground">{stats.orders}</div>
                <div className="text-xs text-muted-foreground">Orders</div>
              </div>
            </div>
          </div>
        </div>

        <HappeningNowStrip announcements={announcements} trips={trips} />

        <ServiceConstellation />

        {/* Two-Column Operational Ledger */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Feed (8 cols) */}
          <div className="lg:col-span-8 space-y-6">
            {/* Live Shuttles */}
            <Card>
              <CardHeader className="pb-3 flex-row items-center justify-between space-y-0 border-b border-border">
                <div>
                  <h2 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                    <Bus className="h-4 w-4 text-secondary" />
                    Next Departing Shuttles
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Real-time seat availability from Haramaya terminal
                  </p>
                </div>
                <Link
                  href="/transport"
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap ml-2"
                >
                  All Routes <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>

              <CardContent className="p-0">
                {isLoading ? (
                  <div className="p-5">
                    <LoadingState label="Checking live shuttle departures..." count={2} />
                  </div>
                ) : trips.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      icon={<Bus className="h-5 w-5" />}
                      title={tripsFailed ? 'Could not load shuttle schedule' : 'No upcoming trips posted yet'}
                      description={
                        tripsFailed
                          ? 'Unable to reach the campus transit server right now. Check back shortly or open Transport.'
                          : 'Operators have not posted departures for this window yet.'
                      }
                      actionLabel="Open Transport Desk"
                      actionHref="/transport"
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {trips.map((trip) => {
                      const depDate = new Date(trip.departureTime);
                      const lowSeats = trip.availableSeats <= 3;
                      return (
                        <div
                          key={trip.id}
                          className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/35 transition-colors"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={lowSeats ? 'danger' : 'success'}>
                                {trip.availableSeats} seats left
                              </Badge>
                              <span className="font-mono text-xs text-muted-foreground">
                                {depDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} &bull;{' '}
                                {depDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                &bull; {trip.vehicleType}
                              </span>
                            </div>
                            <div className="font-display text-sm sm:text-base font-bold text-foreground flex items-center gap-1.5">
                              <span>{trip.route.origin}</span>
                              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="text-primary">{trip.route.destination}</span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {trip.operator?.name || 'Verified Campus Carrier'}
                              {trip.route.estimatedDurationMin ? ` • ~${trip.route.estimatedDurationMin} min` : ''}
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                            <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                              {formatETB(trip.priceMinor)}
                            </span>
                            <Button asChild size="sm" variant="secondary">
                              <Link href="/transport">Select Seat</Link>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>



            {/* Verified Campus Merchants - AliExpress-style showcase */}
            <Card>
              <CardHeader className="pb-3 flex-row items-center justify-between space-y-0 border-b border-border">
                <div>
                  <h2 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                    <Coffee className="h-4 w-4 text-primary" />
                    Top Campus Merchants
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Verified shops with hot deals and full menus.
                  </p>
                </div>
                <Link
                  href="/directory"
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap ml-2"
                >
                  All Merchants <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>

              <CardContent className="pt-5">
                {isLoading ? (
                  <LoadingState label="Loading campus shops..." count={2} />
                ) : businesses.length === 0 ? (
                  <EmptyState
                    icon={<Store className="h-5 w-5" />}
                    title={bizFailed ? 'Could not load campus directory' : 'No verified shops listed yet'}
                    description={
                      bizFailed
                        ? 'Unable to reach the directory service right now. Try opening the Directory directly.'
                        : 'Check the full Campus Directory or apply to list a verified campus shop.'
                    }
                    actionLabel="Open Directory"
                    actionHref="/directory"
                  />
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
                    {businesses.map((biz) => (
                      <MerchantCard key={biz.id} biz={biz} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Trending Products - AliExpress-style hot deals */}
            <Card>
              <CardHeader className="pb-3 flex-row items-center justify-between space-y-0 border-b border-border">
                <div>
                  <h2 className="font-display text-base font-bold text-foreground flex items-center gap-2">
                    <Tag className="h-4 w-4 text-amber-500" />
                    Hot Deals
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Trending items across all campus merchants.
                  </p>
                </div>
                <Link
                  href="/marketplace"
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap ml-2"
                >
                  Marketplace <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>

              <CardContent className="pt-5">
                {isLoading ? (
                  <LoadingState label="Loading hot deals..." count={4} />
                ) : trendingProducts.length === 0 ? (
                  <EmptyState
                    icon={<Tag className="h-5 w-5" />}
                    title="No products listed yet"
                    description="Merchants haven't added items to the marketplace."
                    actionLabel="Browse Marketplace"
                    actionHref="/marketplace"
                  />
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
                    {trendingProducts.map((product) => (
                      <Link
                        key={product.id}
                        href={product.business?.id ? `/shop/${product.business.id}` : '/marketplace'}
                        className="block"
                      >
                        <ProductCard
                          name={product.name}
                          priceMinor={product.priceMinor}
                          imageUrl={product.imageUrl}
                          meta={product.business?.name}
                        />
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Utility Rail (4 cols) - sticky for scroll */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20 self-start">
            {user ? (
              <>
                <TicketStub
                  accent="ink"
                  title={
                    hasAdminAccess(user.roles)
                      ? 'Campus Operations Pass'
                      : hasMerchantAccess(user.roles)
                        ? 'Merchant Partner Pass'
                        : 'Haramaya Digital ID'
                  }
                  subtitle={user.displayName}
                  badge={<Badge variant="success">{getPrimaryRoleLabel(user.roles).toUpperCase()}</Badge>}
                  code={
                    hasAdminAccess(user.roles)
                      ? 'HU-ADMIN-PASS'
                      : hasMerchantAccess(user.roles)
                        ? 'HU-MERCHANT-PASS'
                        : (studentProfile?.studentIdNumber || 'HU-VERIFIED-PASS')
                  }
                  qrValue={`https://campusflow.haramaya.edu.et/verify/id/${user.id}`}
                  meta={[
                    {
                      label: hasMerchantAccess(user.roles) || hasAdminAccess(user.roles) ? 'Role' : 'Department',
                      value:
                        hasAdminAccess(user.roles)
                          ? 'Campus Administrator'
                          : hasMerchantAccess(user.roles)
                            ? 'Verified Merchant'
                            : (studentProfile?.department || 'Haramaya Campus'),
                    },
                    {
                      label: hasMerchantAccess(user.roles) || hasAdminAccess(user.roles) ? 'Campus' : 'Year',
                      value:
                        hasMerchantAccess(user.roles) || hasAdminAccess(user.roles)
                          ? 'Main Campus (Bate)'
                          : studentProfile?.yearOfStudy
                            ? `Year ${studentProfile.yearOfStudy}`
                            : 'Enrolled',
                    },
                  ]}
                  footerRight={
                    hasAdminAccess(user.roles) ? (
                      <Link href="/admin/verifications" className="font-semibold text-primary hover:underline">
                        Admin Portal &rarr;
                      </Link>
                    ) : hasMerchantAccess(user.roles) ? (
                      <Link href="/merchant/dashboard" className="font-semibold text-primary hover:underline">
                        Merchant Hub &rarr;
                      </Link>
                    ) : (
                      <Link href="/profile" className="font-semibold text-primary hover:underline">
                        Open Full Pass &rarr;
                      </Link>
                    )
                  }
                />

                <Card>
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground inline-flex items-center gap-1.5">
                        <CreditCard className="h-4 w-4 text-primary" /> Campus Wallet
                      </span>
                      <Badge variant="success">0% Fee</Badge>
                    </div>
                    <div className="font-display text-2xl font-black text-foreground tabular-nums">
                      {wallet?.balanceMinor !== undefined ? formatETB(wallet.balanceMinor) : '0.00 ETB'}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Integer-cent settlement backed by Telebirr and CBE Birr.
                    </p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Button asChild size="sm">
                        <Link href="/orders">My Orders</Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link href="/profile">Wallet &amp; ID</Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </>
            ) : (
              <Card>
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-primary-50 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                      <GraduationCap className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-base font-bold text-foreground">
                        Student &amp; Partner Access
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Sign in to order meals, view your QR ID, or manage a verified shop.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button asChild size="sm">
                      <Link href="/login">
                        <LogIn className="h-3.5 w-3.5 mr-1.5" /> Sign In
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href="/register">Sign Up</Link>
                    </Button>
                  </div>

                  <details className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
                    <summary className="cursor-pointer font-semibold text-foreground select-none">
                      Pilot Sandbox Credentials
                    </summary>
                    <div className="mt-2.5 space-y-1.5">
                      {[
                        { label: 'Student', email: 'student@haramaya.edu.et' },
                        { label: 'Merchant', email: 'merchant@haramayacafe.et' },
                        { label: 'System Admin', email: 'admin@campusflow.et' },
                      ].map((acct) => (
                        <button
                          key={acct.email}
                          type="button"
                          onClick={() => copyCredentials(acct.label, acct.email)}
                          className="w-full min-h-[40px] flex items-center justify-between rounded-md border border-border bg-card px-2.5 py-1.5 text-left hover:bg-accent transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-foreground">{acct.label}</div>
                            <div className="font-mono text-[11px] text-muted-foreground truncate">
                              {acct.email}
                            </div>
                          </div>
                          <Copy className="h-3.5 w-3.5 text-muted-foreground shrink-0 ml-2" />
                        </button>
                      ))}
                    </div>
                  </details>
                </CardContent>
              </Card>
            )}

            {/* Emergency Hotlines */}
            <Card className="border-rose-200 bg-rose-50/60">
              <CardContent className="p-5 space-y-3 text-xs">
                <div className="font-display font-bold text-sm text-rose-950 flex items-center gap-1.5">
                  <PhoneCall className="h-4 w-4 text-rose-700" /> Campus Emergency Hotlines
                </div>
                <div className="space-y-1 text-rose-950/90">
                  <div className="flex items-center justify-between min-h-[44px]">
                    <span>Campus Clinic (24/7)</span>
                    <a href="tel:0255530112" className="min-h-[44px] flex items-center font-mono font-bold text-rose-800 hover:underline tabular-nums">
                      025-553-0112
                    </a>
                  </div>
                  <div className="flex items-center justify-between min-h-[44px]">
                    <span>Security Patrol</span>
                    <a href="tel:0255530333" className="min-h-[44px] flex items-center font-mono font-bold text-rose-800 hover:underline tabular-nums">
                      025-553-0333
                    </a>
                  </div>
                  <div className="flex items-center justify-between min-h-[44px]">
                    <span>Bate Police Station</span>
                    <a href="tel:0255530991" className="min-h-[44px] flex items-center font-mono font-bold text-rose-950 hover:underline tabular-nums">
                      025-553-0991
                    </a>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Quick Access - fills empty space */}
            <Card>
              <CardContent className="p-5 space-y-3">
                <div className="font-display text-xs font-bold text-foreground">
                  Quick Access
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/learning"
                    className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-muted/30 p-3 hover:border-primary/40 transition-colors min-h-[60px]"
                  >
                    <BookOpen className="h-5 w-5 text-secondary" />
                    <span className="text-[11px] font-semibold text-foreground">Past Papers</span>
                  </Link>
                  <Link
                    href="/events"
                    className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-muted/30 p-3 hover:border-primary/40 transition-colors min-h-[60px]"
                  >
                    <Calendar className="h-5 w-5 text-primary" />
                    <span className="text-[11px] font-semibold text-foreground">Events</span>
                  </Link>
                  <Link
                    href="/housing"
                    className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-muted/30 p-3 hover:border-primary/40 transition-colors min-h-[60px]"
                  >
                    <Home className="h-5 w-5 text-amber-600" />
                    <span className="text-[11px] font-semibold text-foreground">Housing</span>
                  </Link>
                  <Link
                    href="/bookings"
                    className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-muted/30 p-3 hover:border-primary/40 transition-colors min-h-[60px]"
                  >
                    <Wrench className="h-5 w-5 text-slate-600" />
                    <span className="text-[11px] font-semibold text-foreground">Bookings</span>
                  </Link>
                </div>
              </CardContent>
            </Card>

            {/* Campus Info */}
            <Card className="bg-canopy text-on-canopy border-canopy">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  <span className="font-display text-xs font-bold">CampusFlow Pro</span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-90">
                  Your unified campus super-app for Haramaya University. Verified merchants, live shuttle schedules, academic resources, and campus services — all in one place.
                </p>
                <Button asChild size="sm" variant="secondary" className="w-full text-xs">
                  <Link href="/directory">Explore All Services</Link>
                </Button>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
