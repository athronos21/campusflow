-- CreateEnum
CREATE TYPE "BusinessType" AS ENUM ('shop', 'lounge', 'supermarket', 'stationery', 'laundry', 'gym', 'barbershop_male', 'salon_female');

-- CreateEnum
CREATE TYPE "DriverVehicleType" AS ENUM ('sedan', 'taxi', 'suv', 'minivan', 'bus', 'coaster', 'motorcycle', 'tricycle');

-- CreateEnum
CREATE TYPE "DriverStatus" AS ENUM ('pending', 'verified', 'rejected', 'suspended');

-- AlterEnum
ALTER TYPE "CampusRole" ADD VALUE 'driver';

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "type" "BusinessType" NOT NULL DEFAULT 'shop';

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "image_url" TEXT;

-- CreateTable
CREATE TABLE "drivers" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "vehicle_type" "DriverVehicleType" NOT NULL,
    "vehicle_plate" TEXT NOT NULL,
    "vehicleColor" TEXT,
    "license_number" TEXT NOT NULL,
    "license_expiry" TIMESTAMP(3),
    "status" "DriverStatus" NOT NULL DEFAULT 'pending',
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "rating" DOUBLE PRECISION DEFAULT 0,
    "total_trips" INTEGER NOT NULL DEFAULT 0,
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "drivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_trips" (
    "id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "route_id" UUID NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "departure_time" TIMESTAMP(3) NOT NULL,
    "arrival_time" TIMESTAMP(3),
    "available_seats" INTEGER NOT NULL,
    "price_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'ETB',
    "status" "TransportTripStatus" NOT NULL DEFAULT 'scheduled',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_trips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "drivers_user_id_key" ON "drivers"("user_id");

-- CreateIndex
CREATE INDEX "idx_driver_trips_driver_departure" ON "driver_trips"("driver_id", "departure_time");

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_trips" ADD CONSTRAINT "driver_trips_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_trips" ADD CONSTRAINT "driver_trips_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "transport_routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

