'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState, EmptyState } from '@/components/ui/state-views';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { Car, Clock, Star, ShieldCheck, AlertCircle } from 'lucide-react';

interface DriverProfile {
  id: string;
  vehicleType: string;
  vehiclePlate: string;
  vehicleColor?: string;
  licenseNumber: string;
  status: string;
  isVerified: boolean;
  rating?: number;
  totalTrips: number;
  user: {
    displayName: string;
    phone?: string;
    email?: string;
  };
}

export default function DriverProfilePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [profile, setProfile] = useState<DriverProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadProfile = async () => {
    try {
      const data = await apiClient<DriverProfile>('/transport/drivers/my');
      setProfile(data);
    } catch (error: any) {
      if (error.message?.includes('not found')) {
        // No profile exists yet
      } else {
        toast({
          title: 'Failed to load profile',
          description: error.message,
          variant: 'destructive',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = () => {
    if (!profile) return null;
    switch (profile.status) {
      case 'verified':
        return <Badge className="bg-green-500">Verified</Badge>;
      case 'pending':
        return <Badge className="bg-yellow-500">Pending Verification</Badge>;
      case 'rejected':
        return <Badge className="bg-red-500">Rejected</Badge>;
      case 'suspended':
        return <Badge className="bg-orange-500">Suspended</Badge>;
      default:
        return <Badge>{profile.status}</Badge>;
    }
  };

  const getVehicleIcon = () => {
    if (!profile) return '🚗';
    const icons: Record<string, string> = {
      sedan: '🚗',
      taxi: '🚕',
      suv: '🚙',
      minivan: '🚐',
      bus: '🚌',
      coaster: '🚌',
      motorcycle: '🏍️',
      tricycle: '🛺',
    };
    return icons[profile.vehicleType] || '🚗';
  };

  if (!user) {
    return (
      <AppShell>
        <div className="flex items-center justify-center min-h-[50vh]">
          <p className="text-muted-foreground">Please log in to view your driver profile</p>
        </div>
      </AppShell>
    );
  }

  if (loading) {
    return (
      <AppShell>
        <PageHeader title="Driver Profile" backLink="/transport" />
        <LoadingState />
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell>
        <PageHeader title="Driver Profile" backLink="/transport" />
        <div className="max-w-2xl mx-auto">
          <EmptyState
            icon={<Car className="h-12 w-12" />}
            title="No driver profile found"
            description="Register as a driver to start offering rides"
            actionLabel="Register as Driver"
            onAction={() => (window.location.href = '/transport/driver-register')}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        title="Driver Profile"
        description="Manage your driver account and vehicle information"
        backLink="/transport"
      />

      <div className="max-w-2xl mx-auto space-y-6">
        {/* Status Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Car className="h-5 w-5 text-primary" />
                  {profile.user.displayName}
                </CardTitle>
                <CardDescription>{profile.user.email || profile.user.phone}</CardDescription>
              </div>
              {getStatusBadge()}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                <div className="text-2xl">{getVehicleIcon()}</div>
                <div>
                  <div className="text-xs text-muted-foreground">Vehicle Type</div>
                  <div className="font-medium capitalize">{profile.vehicleType}</div>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                <div className="text-2xl">🔖</div>
                <div>
                  <div className="text-xs text-muted-foreground">License Plate</div>
                  <div className="font-medium uppercase">{profile.vehiclePlate}</div>
                </div>
              </div>
            </div>

            {profile.vehicleColor && (
              <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                <div className="text-2xl">🎨</div>
                <div>
                  <div className="text-xs text-muted-foreground">Vehicle Color</div>
                  <div className="font-medium capitalize">{profile.vehicleColor}</div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
              <div className="text-2xl">🪪</div>
              <div>
                <div className="text-xs text-muted-foreground">License Number</div>
                <div className="font-medium">{profile.licenseNumber}</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t">
              <div className="text-center">
                <div className="flex items-center justify-center gap-1 text-xl font-bold text-foreground">
                  <Star className="h-4 w-4 text-amber-500" />
                  {profile.rating?.toFixed(1) || 'N/A'}
                </div>
                <div className="text-xs text-muted-foreground">Rating</div>
              </div>
              <div className="text-center">
                <div className="text-xl font-bold text-foreground">{profile.totalTrips}</div>
                <div className="text-xs text-muted-foreground">Total Trips</div>
              </div>
              <div className="text-center">
                <div className="flex items-center justify-center gap-1 text-xl font-bold text-foreground">
                  <Clock className="h-4 w-4 text-primary" />
                  Active
                </div>
                <div className="text-xs text-muted-foreground">Status</div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Verification Status */}
        {profile.status === 'pending' && (
          <Card className="border-yellow-500/50 bg-yellow-500/5">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-yellow-600 mt-0.5" />
                <div className="text-sm">
                  <p className="font-medium text-yellow-900">Verification Pending</p>
                  <p className="text-yellow-700">Your driver profile is under review by campus administration. You&apos;ll be notified once verified.</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {profile.status === 'verified' && (
          <Card className="border-green-500/50 bg-green-500/5">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-green-600 mt-0.5" />
                <div className="text-sm">
                  <p className="font-medium text-green-900">Verified Driver</p>
                  <p className="text-green-700">You can now create trips and accept passenger bookings.</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {profile.status === 'rejected' && (
          <Card className="border-red-500/50 bg-red-500/5">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-red-600 mt-0.5" />
                <div className="text-sm">
                  <p className="font-medium text-red-900">Profile Rejected</p>
                  <p className="text-red-700">Your driver profile was not approved. Please contact campus administration for more information.</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
