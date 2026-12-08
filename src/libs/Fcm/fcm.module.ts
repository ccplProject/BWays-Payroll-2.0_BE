import { Global, Module } from '@nestjs/common';
import { FcmService } from './fcm.service';

/** Global so any module (MobileApp, MaterialRequisition, ...) can inject FcmService. */
@Global()
@Module({
    providers: [FcmService],
    exports: [FcmService],
})
export class FcmModule { }
