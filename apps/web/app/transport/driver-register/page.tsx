'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadingState } from '@/components/ui/state-views';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { Car, Upload, CheckCircle } from 'lucide-react';

const VEHICLE_TYPES = [
  { value: 'sedan', label: 'Sedan', icon: '🚗' },
  { value: 'taxi', label: 'Taxi', icon: '🚕' },
  { value: 'suv', label: 'SUV', icon: '🚙' },
  { value: 'minivan', label: 'Minivan', icon: '🚐' },
  { value: 'bus', label: 'Bus', icon: '🚌' },
  { value: 'coaster', label: 'Coaster', icon: '🚌' },
  { value: 'motorcycle', label: 'Motorcycle', icon: '🏍️' },
  { value: 'tricycle', label: 'Tricycle (Bajaj)', icon: '🛺' },
];

export default function DriverRegisterPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState('');
  const [formData, setFormData] = useState({
    vehiclePlate: '',
    vehicleColor: '',
    licenseNumber: '',
    licenseExpiry: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) {
      toast({
        title: 'Vehicle type required',
        description: 'Please select your vehicle type',
        variant: 'warning',
      });
      return;
    }

    setLoading(true);
    try {
      await apiClient('/transport/drivers/register', {
        method: 'POST',
        body: JSON.stringify({
          vehicleType: selectedVehicle,
          ...formData,
        }),
      });

      toast({
        title: 'Registration submitted',
        description: 'Your driver profile is pending verification',
        variant: 'success',
      });

      router.push('/transport');
    } catch (error: any) {
      toast({
        title: 'Registration failed',
        description: error.message || 'Something went wrong',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return (
      <AppShell>
        <div className="flex items-center justify-center min-h-[50vh]">
          <p className="text-muted-foreground">Please log in to register as a driver</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        title="Register as Driver"
        description="Join CampusFlow as a ride-sharing driver"
        backLink="/transport"
      />

      <div className="max-w-2xl mx-auto space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Car className="h-5 w-5 text-primary" />
              Vehicle Information
            </CardTitle>
            <CardDescription>
              Provide your vehicle and license details to become a verified driver
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Vehicle Type Selection */}
              <div className="space-y-3">
                <Label>Vehicle Type *</Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {VEHICLE_TYPES.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setSelectedVehicle(type.value)}
                      className={`p-4 rounded-xl border-2 transition-all text-center ${
                        selectedVehicle === type.value
                          ? 'border-primary bg-primary/10'
                          : 'border-border hover:border-primary/50'
                      }`}
                    >
                      <div className="text-2xl mb-1">{type.icon}</div>
                      <div className="text-xs font-medium">{type.label}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Vehicle Plate */}
              <div className="space-y-2">
                <Label htmlFor="vehiclePlate">License Plate Number *</Label>
                <Input
                  id="vehiclePlate"
                  placeholder="AA-1234-AB"
                  value={formData.vehiclePlate}
                  onChange={(e) => setFormData({ ...formData, vehiclePlate: e.target.value })}
                  required
                  className="uppercase"
                />
              </div>

              {/* Vehicle Color */}
              <div className="space-y-2">
                <Label htmlFor="vehicleColor">Vehicle Color</Label>
                <Input
                  id="vehicleColor"
                  placeholder="White"
                  value={formData.vehicleColor}
                  onChange={(e) => setFormData({ ...formData, vehicleColor: e.target.value })}
                />
              </div>

              {/* License Number */}
              <div className="space-y-2">
                <Label htmlFor="licenseNumber">Driver License Number *</Label>
                <Input
                  id="licenseNumber"
                  placeholder="DL-1234567"
                  value={formData.licenseNumber}
                  onChange={(e) => setFormData({ ...formData, licenseNumber: e.target.value })}
                  required
                />
              </div>

              {/* License Expiry */}
              <div className="space-y-2">
                <Label htmlFor="licenseExpiry">License Expiry Date</Label>
                <Input
                  id="licenseExpiry"
                  type="date"
                  value={formData.licenseExpiry}
                  onChange={(e) => setFormData({ ...formData, licenseExpiry: e.target.value })}
                />
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <LoadingState /> : 'Submit Registration'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="bg-muted/30">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <CheckCircle className="h-5 w-5 text-primary mt-0.5" />
              <div className="text-sm text-muted-foreground">
                <p className="font-medium text-foreground mb-1">Verification Process</p>
                <p>Your profile will be reviewed by campus administration. Once verified, you can start offering rides to students and staff.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
