import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { ReconciliationService } from './reconciliation.service';
import { ReconciliationController } from './reconciliation.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [PaymentsController, ReconciliationController],
  providers: [PaymentsService, ReconciliationService],
  exports: [PaymentsService, ReconciliationService],
})
export class PaymentsModule {}
