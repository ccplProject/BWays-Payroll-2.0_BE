import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MaterialRequisitionModule } from '../Transaction/MaterialRequisition/material-requisition.module';
import { ReportLinkModule } from '../Config/ReportLink/report-link.module';
import { MobileAppController } from './mobile-app.controller';
import { MobileAppService } from './mobile-app.service';
import { LeaveAttachmentService } from './leave-attachment.service';

@Module({
    imports: [
        JwtModule.register({
            secret: 'BDS',
            signOptions: { expiresIn: '8h' },
        }),
        MaterialRequisitionModule,
        ReportLinkModule,
    ],
    controllers: [MobileAppController],
    providers: [MobileAppService, LeaveAttachmentService],
    exports: [MobileAppService],
})
export class MobileAppModule {}
