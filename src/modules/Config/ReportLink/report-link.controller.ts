import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ReportLinkService, SaveReportLinkDto } from './report-link.service';

@Controller('config/report-link')
export class ReportLinkController {
    constructor(private readonly reportLinkService: ReportLinkService) { }

    @Get('list')
    async getHeaderList(@Query('moduleNo') moduleNo?: string) {
        return this.reportLinkService.getHeaderList(moduleNo ? Number(moduleNo) : undefined);
    }

    @Get('designations')
    async getDesignations(
        @Query('reportCode') reportCode: string,
        @Query('code') code: string,
    ) {
        return this.reportLinkService.getDesignationsForLink(Number(reportCode), Number(code));
    }

    @Post('save')
    async save(@Body() body: SaveReportLinkDto) {
        return this.reportLinkService.saveReportLink(body);
    }

    @Get('user-levels')
    async getUserLevels(
        @Query('empNo') empNo: string,
        @Query('reportCode') reportCode?: string,
    ) {
        return this.reportLinkService.getUserApprovalLevels(
            Number(empNo),
            reportCode ? Number(reportCode) : 450001,
        );
    }

    @Get('leave-attachment-required')
    async getLeaveAttachmentRequired(@Query('reportCode') reportCode?: string) {
        return this.reportLinkService.getLeaveAttachmentRequired(
            reportCode ? Number(reportCode) : 250001,
        );
    }
}

