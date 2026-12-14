'use client';

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';

export interface Business {
  id: string;
  name: string;
  type: string;
  status: string;
  ownerId: string;
}

interface BusinessContextType {
  businesses: Business[];
  selectedBusinessId: string | null;
  selectedBusiness: Business | null;
  setSelectedBusinessId: (id: string) => void;
  isLoading: boolean;
  setBusinesses: (biz: Business[]) => void;
}

export type { BusinessContextType };

const BusinessContext = createContext<BusinessContextType | undefined>(undefined);

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [selectedBusinessId, setSelectedBusinessIdState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load businesses from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('merchant_businesses');
    const storedSelected = localStorage.getItem('selected_business_id');
    if (stored) {
      try {
        setBusinesses(JSON.parse(stored));
      } catch (e) {
        console.error('Failed to parse stored businesses:', e);
      }
    }
    if (storedSelected) {
      setSelectedBusinessIdState(storedSelected);
    }
    setIsLoading(false);
  }, []);

  const setSelectedBusinessId = useCallback((id: string) => {
    setSelectedBusinessIdState(id);
    localStorage.setItem('selected_business_id', id);
  }, []);

  const setBusinessesData = useCallback((biz: Business[]) => {
    setBusinesses(biz);
    localStorage.setItem('merchant_businesses', JSON.stringify(biz));
    // Auto-select first business if none selected
    if (!selectedBusinessId && biz.length > 0) {
      setSelectedBusinessId(biz[0].id);
    }
  }, [selectedBusinessId, setSelectedBusinessId]);

  const selectedBusiness = businesses.find((b) => b.id === selectedBusinessId) || null;

  return (
    <BusinessContext.Provider
      value={{
        businesses,
        selectedBusinessId,
        selectedBusiness,
        setSelectedBusinessId,
        isLoading,
        setBusinesses: setBusinessesData,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusinessContext() {
  const context = useContext(BusinessContext);
  if (!context) {
    throw new Error('useBusinessContext must be used within BusinessProvider');
  }
  return context;
}
