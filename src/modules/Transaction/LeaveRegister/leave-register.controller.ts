import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { LeaveRegisterService } from './leave-register.service';

@Controller('transaction/leave-register')
export class LeaveRegisterController {
    constructor(private readonly leaveRegisterService: LeaveRegisterService) { }

    @Get('employees')
    async getEmployees() {
        return this.leaveRegisterService.getEmployees();
    }

    @Get('report')
    async getReport(
        @Query('fromDate') fromDate?: string,
        @Query('toDate') toDate?: string,
        @Query('empNo') empNo?: string,
    ) {
        return this.leaveRegisterService.getReport({ fromDate, toDate, empNo });
    }

    @Get('attachment/:tranNo')
    async getAttachment(@Param('tranNo') tranNo: string, @Res() res: Response) {
        const f = await this.leaveRegisterService.getAttachmentFile(tranNo);
        res.setHeader('Content-Type', f.mime);
        res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.originalName)}`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.sendFile(f.abs);
    }
}
