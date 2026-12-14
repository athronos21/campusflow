'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TicketStub } from '@/components/ui/ticket-stub';
import { LoadingState, EmptyState, AuthPromptCard } from '@/components/ui/state-views';
import { OrderStatusBadge } from '@/components/commerce/order-status-badge';
import { useToast } from '@/components/ui/toast';
import { formatETB } from '@/lib/utils';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { WalletTopupDialog } from '@/components/commerce/wallet-topup-dialog';
import { RotateCw, ShoppingBag, QrCode, Check, Wallet, Plus } from 'lucide-react';

interface OrderItem {
  id: string;
  productName: string;
  unitPriceMinor: number | string;
  quantity: number;
}

interface Order {
  id: string;
  business: { id: string; name: string };
  status: string;
  paymentStatus: string;
  subtotalMinor?: number | string;
  feeMinor?: number | string;
  totalMinor: number | string;
  createdAt: string;
  items: OrderItem[];
}

const ORDER_STEPS = ['pending', 'preparing', 'ready', 'completed'] as const;

function getStepIndex(status: string): number {
  const s = status.toLowerCase();
  if (s === 'accepted' || s === 'preparing') return 1;
  if (s === 'ready') return 2;
  if (s === 'completed') return 3;
  return 0;
}

export default function StudentOrdersPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [pickupModalOrder, setPickupModalOrder] = useState<Order | null>(null);
  const [walletBalanceMinor, setWalletBalanceMinor] = useState<string | null>(null);
  const [payingWalletOrderId, setPayingWalletOrderId] = useState<string | null>(null);
  const [showTopupModal, setShowTopupModal] = useState(false);

  const fetchWalletBalance = useCallback(async () => {
    if (!user) return;
    try {
      const w = await apiClient<{ balanceMinor: string }>('/wallet/me');
      setWalletBalanceMinor(w.balanceMinor);
    } catch {
      // Wallet balance optional if unavailable
    }
  }, [user]);

  const fetchOrders = useCallback(async () => {
    if (!user) {
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const response = await apiClient<{ data: Order[]; pagination: any }>('/orders/my-orders');
      setOrders(response.data || []);
    } catch (err) {
      console.error('Failed to fetch orders:', err);
      setOrders([]);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setIsLoading(false);
      return;
    }

    fetchOrders();
    fetchWalletBalance();

    const interval = window.setInterval(fetchOrders, 8000);
    return () => {
      window.clearInterval(interval);
    };
  }, [user, fetchOrders, fetchWalletBalance]);

  async function handlePayWithWallet(order: Order) {
    try {
      setPayingWalletOrderId(order.id);
      const res = await apiClient<{
        success: boolean;
        newBalanceMinor: string;
        buyerFeeMinor: string;
      }>(`/orders/${order.id}/pay-wallet`, {
        method: 'POST',
      });
      setWalletBalanceMinor(res.newBalanceMinor);
      toast({
        title: 'Paid from CampusFlow Wallet',
        description: `Order settled. Remaining balance: ${formatETB(res.newBalanceMinor)}`,
        variant: 'success',
      });
      await fetchOrders();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Wallet payment failed';
      toast({ title: 'Wallet payment failed', description: msg, variant: 'error' });
    } finally {
      setPayingWalletOrderId(null);
    }
  }

  return (
    <AppShell maxWidth="5xl">
      <div className="space-y-6">
        <PageHeader
          title="Live Campus Orders"
          description={
            user
              ? `Signed in as ${user.displayName}. Real-time kitchen progress and CampusFlow Wallet settlement.`
              : 'Track kitchen preparation live and view counter pickup QR passes.'
          }
          action={
            user ? (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setShowTopupModal(true)}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> Top Up Wallet
                </Button>
                <Button variant="outline" size="sm" onClick={fetchOrders}>
                  <RotateCw className="w-3.5 h-3.5 mr-1.5" /> Refresh Queue
                </Button>
              </div>
            ) : undefined
          }
        />

        {user && walletBalanceMinor !== null && (
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3 bg-primary-50/40 border-primary/20">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-muted-foreground">CampusFlow Wallet Balance</div>
                <div className="font-mono text-base font-black text-foreground tabular-nums">
                  {formatETB(walletBalanceMinor)}
                </div>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => setShowTopupModal(true)}>
              <Plus className="w-3.5 h-3.5 mr-1" /> Add Funds (All Ethiopian Banks)
            </Button>
          </Card>
        )}

        {authLoading || (isLoading && (!orders || orders.length === 0)) ? (
          <LoadingState label="Loading your campus orders..." count={2} />
        ) : !user ? (
          <AuthPromptCard
            title="Sign in to view your orders"
            description="Sign in with your student account to track cafeteria prep updates and access your pickup QR passes."
            returnTo="/orders"
          />
        ) : !orders || orders.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="w-6 h-6" />}
            title="No campus orders yet"
            description="Order a meal, coffee, or printing service from any verified campus shop to track it live here."
            actionLabel="Explore Campus Directory"
            actionHref="/directory"
          />
        ) : (
          <div className="space-y-4">
            {(orders || []).map((order) => {
              const isPaid = order.paymentStatus === 'paid';
              const isTerminalFailure =
                order.status.toLowerCase() === 'cancelled' || order.status.toLowerCase() === 'rejected';
              const stepIdx = getStepIndex(order.status);

              return (
                <Card key={order.id} className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display font-bold text-foreground text-base">
                          {order.business?.name || 'Campus Cafe'}
                        </h2>
                        <OrderStatusBadge status={order.status} />
                        <Badge variant={isPaid ? 'success' : 'warning'}>
                          {isPaid ? 'PAID' : 'UNPAID'}
                        </Badge>
                      </div>

                      <div className="text-xs text-muted-foreground space-y-0.5">
                        {order.items.map((item) => (
                          <div key={item.id}>
                            <span className="font-mono font-bold text-foreground">{item.quantity}x</span>{' '}
                            {item.productName}{' '}
                            <span className="font-mono">({formatETB(item.unitPriceMinor)} each)</span>
                          </div>
                        ))}
                      </div>

                      <div className="font-mono text-[11px] text-muted-foreground">
                        #{order.id.slice(0, 8).toUpperCase()} &bull;{' '}
                        {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} &bull;{' '}
                        {new Date(order.createdAt).toLocaleDateString()}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row md:flex-col items-start sm:items-center md:items-end justify-between gap-3 pt-3 md:pt-0 border-t md:border-t-0 border-border shrink-0">
                      <div className="text-left md:text-right space-y-0.5">
                        {Number(order.feeMinor || 0) > 0 && order.subtotalMinor !== undefined && (
                          <div className="text-[11px] text-muted-foreground font-mono">
                            Subtotal {formatETB(order.subtotalMinor)} + Fee {formatETB(order.feeMinor || 0)}
                          </div>
                        )}
                        <div className="text-[11px] font-semibold text-muted-foreground">Total</div>
                        <div className="font-mono text-xl font-black text-secondary tabular-nums">
                          {formatETB(order.totalMinor)}
                        </div>
                      </div>

                      {isPaid && (
                        <Button size="sm" variant="outline" onClick={() => setPickupModalOrder(order)}>
                          <QrCode className="w-3.5 h-3.5 mr-1.5 text-primary" /> Pickup QR Pass
                        </Button>
                      )}

                      {!isPaid && !isTerminalFailure && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            disabled={payingWalletOrderId === order.id}
                            onClick={() => handlePayWithWallet(order)}
                          >
                            <Wallet className="w-3.5 h-3.5 mr-1.5" />
                            {payingWalletOrderId === order.id ? 'Paying...' : 'Pay from Wallet'}
                          </Button>
                          {walletBalanceMinor !== null && BigInt(walletBalanceMinor) < BigInt(order.totalMinor) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setShowTopupModal(true)}
                            >
                              <Plus className="w-3.5 h-3.5 mr-1" /> Top Up Wallet
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4-Step Live Progress Strip */}
                  {!isTerminalFailure && (
                    <div className="pt-3 border-t border-border grid grid-cols-4 gap-2">
                      {ORDER_STEPS.map((step, idx) => {
                        const reached = idx <= stepIdx;
                        return (
                          <div key={step} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full transition-colors ${reached ? 'bg-primary' : 'bg-muted'
                                }`}
                            />
                            <div
                              className={`text-[11px] font-semibold capitalize flex items-center gap-1 ${reached ? 'text-foreground' : 'text-muted-foreground'
                                }`}
                            >
                              {reached && <Check className="h-3 w-3 text-primary" />}
                              <span>{step}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <WalletTopupDialog
        open={showTopupModal}
        onOpenChange={setShowTopupModal}
        onSuccess={(newBalance) => {
          setWalletBalanceMinor(newBalance);
        }}
      />

      {/* Pickup QR Pass Dialog */}
      <Dialog
        open={Boolean(pickupModalOrder)}
        onOpenChange={(open) => {
          if (!open) setPickupModalOrder(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Counter Pickup Pass</DialogTitle>
            <DialogDescription>
              Show this QR stub at the merchant counter to collect your order.
            </DialogDescription>
          </DialogHeader>

          {pickupModalOrder && (
            <TicketStub
              accent="primary"
              title={pickupModalOrder.business?.name || 'Campus Cafeteria'}
              subtitle={pickupModalOrder.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
              badge={<Badge variant="success">PAID</Badge>}
              code={`ORD-${pickupModalOrder.id.slice(0, 8).toUpperCase()}`}
              qrValue={`CAMPUSFLOW:PICKUP:${pickupModalOrder.id}:${pickupModalOrder.business?.id}`}
              meta={[
                { label: 'Status', value: pickupModalOrder.status.toUpperCase() },
                { label: 'Total', value: formatETB(pickupModalOrder.totalMinor) },
              ]}
            />
          )}

          <DialogFooter>
            <Button type="button" onClick={() => setPickupModalOrder(null)} className="w-full">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
