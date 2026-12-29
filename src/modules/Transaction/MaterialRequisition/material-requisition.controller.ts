import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import {
    ActionMaterialReqDto,
    MaterialRequisitionService,
    SaveMaterialReqDto,
} from './material-requisition.service';

@Controller('transaction/material-requisition')
export class MaterialRequisitionController {
    constructor(private readonly materialReqService: MaterialRequisitionService) { }

    @Get('config')
    async getConfig(
        @Query('tranType') tranType?: string,
        @Query('tranSubType') tranSubType?: string,
    ) {
        return this.materialReqService.getConfig(
            tranType ? Number(tranType) : undefined,
            tranSubType ? Number(tranSubType) : undefined,
        );
    }

    @Get('employees')
    async getEmployees() {
        return this.materialReqService.getEmployees();
    }

    @Get('list')
    async getList(
        @Query('empNo') empNo?: string,
        @Query('statusCode') statusCode?: string,
    ) {
        return this.materialReqService.getList({
            empNo: empNo ? Number(empNo) : undefined,
            statusCode: statusCode !== undefined && statusCode !== '' ? Number(statusCode) : undefined,
        });
    }

    @Get('report')
    async getReport(
        @Query('fromDate') fromDate?: string,
        @Query('toDate') toDate?: string,
        @Query('empNo') empNo?: string,
        @Query('statusCode') statusCode?: string,
    ) {
        return this.materialReqService.getReport({
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            empNo: empNo ? Number(empNo) : undefined,
            statusCode: statusCode !== undefined && statusCode !== '' ? Number(statusCode) : undefined,
        });
    }

    @Get(':reqNo')
    async getById(@Param('reqNo') reqNo: string) {
        return this.materialReqService.getById(reqNo);
    }

    @Post()
    async save(@Body() body: SaveMaterialReqDto) {
        return this.materialReqService.saveRequisition(body);
    }

    @Post('action')
    async approveOrReject(@Body() body: ActionMaterialReqDto) {
        return this.materialReqService.approveOrReject(body);
    }

    @Delete(':reqNo')
    async remove(
        @Param('reqNo') reqNo: string,
        @Query('userLogin') userLogin?: string,
    ) {
        return this.materialReqService.deleteRequisition(reqNo, userLogin);
    }
}

