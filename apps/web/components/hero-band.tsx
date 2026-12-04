'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  Megaphone,
  Bus,
  Coffee,
  Home,
  BookOpen,
  Calendar,
  Wrench,
  Tag,
  ShieldCheck,
  Store,
  ArrowRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { resolveMediaUrl } from '@/lib/api-client';

export interface HeroTrip {
  id: string;
  departureTime: string;
  availableSeats: number;
  priceMinor: number | string;
  route: { origin: string; destination: string };
}

export interface HeroAnnouncement {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

interface ServiceTile {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  image: string;
  wide?: boolean;
}

const SERVICE_TILES: ServiceTile[] = [
  { href: '/directory', label: 'Cafes & Shops', icon: Coffee, image: '/uploads/products/buna.jpg', wide: true },
  { href: '/transport', label: 'Shuttles', icon: Bus, image: '/uploads/products/usbc-cable.jpg' },
  { href: '/housing', label: 'Housing', icon: Home, image: '/uploads/housing/apartment-bate.jpg' },
  { href: '/learning', label: 'Past Papers', icon: BookOpen, image: '/uploads/products/thesis-binding.jpg' },
  { href: '/events', label: 'Events', icon: Calendar, image: '/uploads/products/croissant-tea.jpg', wide: true },
  { href: '/bookings', label: 'Bookings', icon: Wrench, image: '/uploads/products/markers.jpg' },
  { href: '/marketplace', label: 'Marketplace', icon: Tag, image: '/uploads/products/mango-juice.jpg' },
  { href: '/maintenance', label: 'Maintenance', icon: ShieldCheck, image: '/uploads/products/laptop-diagnostics.jpg' },
];

function HillTexture() {
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 1440 400"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.5" className="text-foreground">
        <path d="M0,320 C180,260 320,300 520,250 C720,200 860,280 1080,230 C1240,195 1360,240 1440,210 L1440,400 L0,400 Z" opacity="0.5" />
        <path d="M0,350 C200,310 380,340 600,300 C820,260 980,330 1200,290 C1320,270 1400,300 1440,285 L1440,400 L0,400 Z" opacity="0.35" />
        <path d="M0,280 C160,230 340,270 540,220 C740,175 900,250 1120,205 C1280,175 1380,215 1440,195" opacity="0.4" />
        <path d="M0,240 C200,200 420,235 640,195 C860,158 1040,220 1260,185 C1350,170 1410,195 1440,182" opacity="0.3" />
      </g>
    </svg>
  );
}

function ServiceTileCard({ tile, index }: { tile: ServiceTile; index: number }) {
  const Icon = tile.icon;
  const src = resolveMediaUrl(tile.image);
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = src && !imgFailed;

  return (
    <Link
      href={tile.href}
      className={`group relative overflow-hidden rounded-2xl border border-border bg-card card-lift block ${
        tile.wide ? 'sm:col-span-2' : ''
      }`}
      style={{ ['--stagger' as string]: `${index * 60}ms` }}
    >
      <div className={`relative w-full ${tile.wide ? 'aspect-[16/9] sm:aspect-[2/1]' : 'aspect-[4/3]'}`}>
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src!}
            alt={tile.label}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="absolute inset-0 bg-canopy flex items-center justify-center">
            <Icon className="h-10 w-10 text-on-canopy/80" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 flex items-end justify-between gap-2 p-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm text-white">
              <Icon className="h-4 w-4" />
            </span>
            <span className="truncate text-sm font-bold text-white drop-shadow">{tile.label}</span>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-white/80 transition-transform duration-200 group-hover:translate-x-0.5" />
        </div>
      </div>
    </Link>
  );
}

export function ServiceConstellation() {
  return (
    <section aria-label="Campus services" className="space-y-3">
      <h2 className="font-display text-lg font-bold text-foreground px-1">
        Explore campus life
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SERVICE_TILES.map((tile, i) => (
          <div key={tile.href + tile.label} className="animate-fade-rise" style={{ ['--stagger' as string]: `${i * 60}ms` }}>
            <ServiceTileCard tile={tile} index={i} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function HeroBand({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
}: {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: (e: React.FormEvent) => void;
}) {
  const [greeting, setGreeting] = useState('Welcome');

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
  }, []);

  return (
    <section className="bg-dawn grain relative overflow-hidden rounded-3xl border border-border">
      <div className="ambient-glow-ochre absolute -top-24 -right-24 h-[28rem] w-[28rem] rounded-full blur-3xl" />
      <div className="ambient-glow-sage absolute -bottom-32 -left-24 h-[26rem] w-[26rem] rounded-full blur-3xl" />
      <HillTexture />

      <div className="relative z-10 px-5 py-10 sm:px-10 sm:py-14 space-y-6">
        <div className="max-w-2xl space-y-3">
          <p className="animate-fade-rise text-xs font-bold uppercase tracking-[0.2em] text-secondary">
            {greeting} · Haramaya University
          </p>
          <h1 className="animate-fade-rise font-display text-4xl sm:text-5xl font-black tracking-tight text-foreground leading-[1.05]" style={{ ['--stagger' as string]: '60ms' }}>
            Your campus,
            <br />
            <span className="text-primary">alive.</span>
          </h1>
          <p className="animate-fade-rise text-sm sm:text-base text-muted-foreground max-w-xl leading-relaxed" style={{ ['--stagger' as string]: '120ms' }}>
            Live cafeteria menus, Dire Dawa &amp; Harar shuttle seats, verified off-campus rooms, and exam archives — all in one place.
          </p>
        </div>

        <form
          onSubmit={onSearchSubmit}
          className="animate-fade-rise flex max-w-xl flex-col gap-2.5 sm:flex-row"
          style={{ ['--stagger' as string]: '180ms' }}
        >
          <div className="glass relative flex-1 rounded-full border border-border/70 shadow-[var(--card-shadow)]">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="pulse-search"
              name="q"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search cafeterias, shuttles, past papers..."
              className="h-12 rounded-full border-0 bg-transparent pl-11 pr-4 text-sm shadow-none focus-visible:ring-0"
            />
          </div>
          <Button type="submit" className="h-12 rounded-full px-6 font-bold">
            Search Shops
          </Button>
          <Button asChild variant="outline" className="h-12 rounded-full px-5">
            <Link href="/merchant/register">
              <Store className="mr-1.5 h-4 w-4 text-primary" />
              Open a Campus Shop
            </Link>
          </Button>
        </form>
      </div>
    </section>
  );
}

export function HappeningNowStrip({
  announcements,
  trips,
}: {
  announcements: HeroAnnouncement[];
  trips: HeroTrip[];
}) {
  const chips: React.ReactNode[] = [];

  announcements.forEach((a) => {
    chips.push(
      <Link
        key={`ann-${a.id}`}
        href="/directory"
        className="glass flex min-w-[220px] max-w-[300px] items-center gap-2.5 rounded-2xl border border-border/70 px-3.5 py-2.5 text-left transition-transform hover:-translate-y-0.5"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-canopy text-on-canopy">
          <Megaphone className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-bold text-foreground">{a.title}</span>
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Campus notice
          </span>
        </span>
      </Link>,
    );
  });

  trips.slice(0, 3).forEach((t) => {
    const dep = new Date(t.departureTime);
    chips.push(
      <Link
        key={`trip-${t.id}`}
        href="/transport"
        className="glass flex min-w-[220px] max-w-[300px] items-center gap-2.5 rounded-2xl border border-border/70 px-3.5 py-2.5 text-left transition-transform hover:-translate-y-0.5"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary/10 text-secondary">
          <Bus className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-xs font-bold text-foreground">
            {t.route.origin} → {t.route.destination}
          </span>
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {dep.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ·{' '}
            {dep.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })} · {t.availableSeats} seats
          </span>
        </span>
      </Link>,
    );
  });

  if (chips.length === 0) return null;

  return (
    <section aria-label="Happening now" className="space-y-2">
      <div className="flex items-center gap-2 px-1">
        <Badge variant="secondary">Happening now</Badge>
      </div>
      <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">{chips}</div>
    </section>
  );
}
