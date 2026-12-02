import { Store, Coffee, ShoppingBag, Printer, Waves, Dumbbell, Scissors, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { BusinessType } from '@campusflow/contracts';

export interface MerchantTypeConfig {
  id: BusinessType;
  label: string;
  description: string;
  icon: LucideIcon;
  color: string; // Tailwind classes: "text-X bg-X border-X"
}

export const MERCHANT_TYPES: MerchantTypeConfig[] = [
  { id: 'shop', label: 'Shop & Retail', description: 'General retail, bookstore, clothing, campus merchandise', icon: Store, color: 'text-stone-700 bg-stone-100 border-stone-300' },
  { id: 'lounge', label: 'Lounge (Food & Drink)', description: 'Cafeterias, cafes, juice bars, restaurants, coffee houses', icon: Coffee, color: 'text-amber-800 bg-amber-50 border-amber-200' },
  { id: 'supermarket', label: 'Supermarket', description: 'Mini-markets, grocery kiosks, daily essentials', icon: ShoppingBag, color: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  { id: 'stationery', label: 'Stationery & Print', description: 'Printing, photocopying, binding, academic supplies', icon: Printer, color: 'text-blue-800 bg-blue-50 border-blue-200' },
  { id: 'laundry', label: 'Laundry', description: 'Washing, ironing, dry-cleaning services', icon: Waves, color: 'text-cyan-800 bg-cyan-50 border-cyan-200' },
  { id: 'gym', label: 'Gym & Fitness', description: 'Fitness centers, weights, workout spaces', icon: Dumbbell, color: 'text-orange-800 bg-orange-50 border-orange-200' },
  { id: 'barbershop_male', label: 'Barbershop (Male)', description: 'Haircuts, men\'s grooming', icon: Scissors, color: 'text-indigo-800 bg-indigo-50 border-indigo-200' },
  { id: 'salon_female', label: 'Salon (Female)', description: 'Hair styling, braiding, cosmetics', icon: Sparkles, color: 'text-rose-800 bg-rose-50 border-rose-200' },
];

export function getMerchantType(id: string): MerchantTypeConfig {
  return MERCHANT_TYPES.find((t) => t.id === id) || MERCHANT_TYPES[0];
}
