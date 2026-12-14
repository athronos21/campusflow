import { Module } from '@nestjs/common';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { PrismaModule } from '../prisma/prisma.module';
import { VerifyEtService } from '../payments/verify-et.service';

@Module({
  imports: [PrismaModule],
  controllers: [WalletController],
  providers: [WalletService, VerifyEtService],
  exports: [WalletService],
})
export class WalletModule {}
