'use client';

import React, { useState } from 'react';
import { ETHIOPIAN_PAYMENT_PROVIDERS, type EthiopianBankProvider } from '@campusflow/contracts';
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
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api-client';
import { formatETB } from '@/lib/utils';
import { Building2, Smartphone, Loader2, CheckCircle2 } from 'lucide-react';

interface WalletTopupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (newBalanceMinor: string) => void;
  suggestedAmountETB?: string;
}

export function WalletTopupDialog({
  open,
  onOpenChange,
  onSuccess,
  suggestedAmountETB = '',
}: WalletTopupDialogProps) {
  const { toast } = useToast();
  const [selectedProvider, setSelectedProvider] = useState<EthiopianBankProvider>('telebirr');
  const [amountETB, setAmountETB] = useState<string>(suggestedAmountETB);
  const [reference, setReference] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const activeProvider =
    ETHIOPIAN_PAYMENT_PROVIDERS.find((p) => p.id === selectedProvider) ||
    ETHIOPIAN_PAYMENT_PROVIDERS[0];

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setReference('');
      setAmountETB(suggestedAmountETB);
    } else if (suggestedAmountETB && !amountETB) {
      setAmountETB(suggestedAmountETB);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(amountETB);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast({
        title: 'Invalid amount',
        description: 'Enter a positive amount in ETB.',
        variant: 'error',
      });
      return;
    }
    if (reference.trim().length < 4) {
      toast({
        title: 'Transaction reference required',
        description: 'Paste your bank or mobile money transaction reference (at least 4 characters).',
        variant: 'error',
      });
      return;
    }

    try {
      setIsSubmitting(true);
      const amountMinor = Math.round(parsedAmount * 100).toString();
      const res = await apiClient<{
        success: boolean;
        balanceMinor: string;
        referenceNumber: string;
      }>('/wallet/topup/verify', {
        method: 'POST',
        body: JSON.stringify({
          provider: selectedProvider,
          reference: reference.trim(),
          amountMinor,
        }),
      });

      toast({
        title: 'Wallet topped up',
        description: `New balance: ${formatETB(res.balanceMinor)}`,
        variant: 'success',
      });
      setReference('');
      setAmountETB('');
      onOpenChange(false);
      onSuccess?.(res.balanceMinor);
    } catch (err: unknown) {
      toast({
        title: 'Top-up verification failed',
        description: err instanceof Error ? err.message : 'Could not verify payment reference.',
        variant: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Top Up CampusFlow Wallet</DialogTitle>
          <DialogDescription>
            Transfer from any Ethiopian bank or mobile money service, then paste your receipt reference to credit your wallet.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Select Ethiopian Bank or Mobile Money</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {ETHIOPIAN_PAYMENT_PROVIDERS.map((provider) => {
                const isSelected = selectedProvider === provider.id;
                return (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() => setSelectedProvider(provider.id)}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-left transition-colors ${
                      isSelected
                        ? 'border-primary bg-primary/5 text-foreground'
                        : 'border-border bg-card hover:bg-muted/50 text-foreground'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {provider.type === 'mobile_money' ? (
                        <Smartphone className="w-4 h-4 text-primary shrink-0" />
                      ) : (
                        <Building2 className="w-4 h-4 text-secondary shrink-0" />
                      )}
                      <span className="text-xs font-semibold truncate">{provider.label}</span>
                    </div>
                    <Badge variant={provider.type === 'mobile_money' ? 'success' : 'default'} className="text-[10px] shrink-0">
                      {provider.type === 'mobile_money' ? 'Mobile' : 'Bank'}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg bg-muted/50 border border-border p-3 text-xs space-y-1">
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
              <span>{activeProvider.label} Instructions</span>
            </div>
            <p className="text-muted-foreground leading-relaxed">{activeProvider.instructions}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="topup-amount">Amount (ETB) *</Label>
              <Input
                id="topup-amount"
                type="number"
                step="0.01"
                min="1"
                required
                placeholder="e.g. 250.00"
                value={amountETB}
                onChange={(e) => setAmountETB(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="topup-ref">Transaction / Receipt Ref *</Label>
              <Input
                id="topup-ref"
                type="text"
                required
                placeholder="e.g. FT26345XYZ9"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Verifying...
                </>
              ) : (
                'Verify & Add to Wallet'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
