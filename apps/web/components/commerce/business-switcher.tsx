'use client';

import React from 'react';
import { Store } from 'lucide-react';
import { useBusinessContext } from '@/lib/business-context';

export function BusinessSwitcher() {
  const { businesses, selectedBusinessId, setSelectedBusinessId, isLoading } = useBusinessContext();

  if (isLoading || businesses.length <= 1) {
    return null;
  }

  return (
    <div className="flex items-center gap-2">
      <Store className="h-4 w-4 text-muted-foreground" />
      <select
        value={selectedBusinessId || ''}
        onChange={(e) => setSelectedBusinessId(e.target.value)}
        className="h-9 px-3 rounded-md border border-input bg-background text-sm font-medium focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        {businesses.map((business) => (
          <option key={business.id} value={business.id}>
            {business.name}
          </option>
        ))}
      </select>
    </div>
  );
}
