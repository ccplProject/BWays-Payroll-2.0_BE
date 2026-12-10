import { Module } from '@nestjs/common';
import { ReportLinkController } from './report-link.controller';
import { ReportLinkService } from './report-link.service';

@Module({
    controllers: [ReportLinkController],
    providers: [ReportLinkService],
    exports: [ReportLinkService],
})
export class ReportLinkModule { }

