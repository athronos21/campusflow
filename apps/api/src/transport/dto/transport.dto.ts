import { IsString, IsOptional, IsUUID, IsNumber, Min, IsIn, IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SearchTripsQueryDto {
  @ApiPropertyOptional({ example: 'Haramaya Main Campus' })
  @IsOptional()
  @IsString()
  origin?: string;

  @ApiPropertyOptional({ example: 'Dire Dawa' })
  @IsOptional()
  @IsString()
  destination?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  campusId?: string;

  @ApiPropertyOptional({ example: '2026-11-19' })
  @IsOptional()
  @IsString()
  date?: string;
}

export class CreateTicketReservationDto {
  @ApiProperty({ example: 'uuid' })
  @IsUUID()
  tripId: string;

  @ApiProperty({ example: 4 })
  @IsNumber()
  @Min(1)
  seatNumber: number;

  @ApiProperty({ example: 'Tigist Haile' })
  @IsString()
  passengerName: string;

  @ApiProperty({ example: '+251922334455' })
  @IsString()
  passengerPhone: string;

  @ApiPropertyOptional({ example: 'telebirr', enum: ['telebirr', 'cbe_birr', 'cash_at_station'] })
  @IsOptional()
  @IsIn(['telebirr', 'cbe_birr', 'cash_at_station'])
  paymentProvider?: string;
}

export class RegisterDriverDto {
  @ApiProperty({ example: 'sedan', enum: ['sedan', 'taxi', 'suv', 'minivan', 'bus', 'coaster', 'motorcycle', 'tricycle'] })
  @IsIn(['sedan', 'taxi', 'suv', 'minivan', 'bus', 'coaster', 'motorcycle', 'tricycle'])
  vehicleType: string;

  @ApiProperty({ example: 'AA-1234-AB' })
  @IsString()
  vehiclePlate: string;

  @ApiPropertyOptional({ example: 'White' })
  @IsOptional()
  @IsString()
  vehicleColor?: string;

  @ApiProperty({ example: 'DL-1234567' })
  @IsString()
  licenseNumber: string;

  @ApiPropertyOptional({ example: '2028-12-31' })
  @IsOptional()
  @IsDateString()
  licenseExpiry?: string;
}

export class CreateDriverTripDto {
  @ApiProperty({ example: 'uuid' })
  @IsUUID()
  routeId: string;

  @ApiProperty({ example: 'Haramaya Main Campus' })
  @IsString()
  origin: string;

  @ApiProperty({ example: 'Dire Dawa' })
  @IsString()
  destination: string;

  @ApiProperty({ example: '2026-12-06T14:00:00Z' })
  @IsDateString()
  departureTime: string;

  @ApiPropertyOptional({ example: '2026-12-06T15:00:00Z' })
  @IsOptional()
  @IsDateString()
  arrivalTime?: string;

  @ApiProperty({ example: 3 })
  @IsNumber()
  @Min(1)
  availableSeats: number;

  @ApiProperty({ example: 5000 })
  @IsNumber()
  @Min(0)
  priceMinor: number;
}
