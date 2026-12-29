import { Module } from '@nestjs/common';
import { HrCircularController } from './hr-circular.controller';
import { HrCircularService } from './hr-circular.service';

@Module({
  controllers: [HrCircularController],
  providers: [HrCircularService],
})
export class HrCircularModule {}
