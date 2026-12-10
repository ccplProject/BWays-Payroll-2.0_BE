import { Module } from '@nestjs/common';
import { LeaveAttachmentService } from '../../MobileApp/leave-attachment.service';
import { LeaveRegisterController } from './leave-register.controller';
import { LeaveRegisterService } from './leave-register.service';

@Module({
    controllers: [LeaveRegisterController],
    providers: [LeaveRegisterService, LeaveAttachmentService],
})
export class LeaveRegisterModule { }
