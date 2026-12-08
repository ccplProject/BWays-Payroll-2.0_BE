import { Body, Controller, Get, Param, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { Public } from '../../auth/Public';
import { MobileAppService } from './mobile-app.service';

@Controller('app')
export class MobileAppController {
    constructor(private readonly mobileAppService: MobileAppService) {}

    // ─── Onboarding & Auth ─────────────────────────────────────────────────────
    @Public()
    @Post('validate_company_code')
    async validateCompanyCode(@Body() body: any) {
        return await this.mobileAppService.validateCompanyCode(body?.companyCode || body?.companyUnique);
    }

    @Public()
    @Post('get_companies')
    async getCompanies(@Body() body: any) {
        return await this.mobileAppService.getCompanies(body);
    }

    @Public()
    @Post('app_login')
    async appLogin(@Body() body: any) {
        return await this.mobileAppService.appLogin(body);
    }

    @Post('get_role_code')
    async getRoleCode(@Body() body: any) {
        return await this.mobileAppService.getRoleCode(body?.USER_ID || body?.userId);
    }

    @Post('change_employee_password')
    async changeEmployeePassword(@Body() body: any) {
        return await this.mobileAppService.changeEmployeePassword(body);
    }

    // ─── Common & Menu Helpers ─────────────────────────────────────────────────
    @Post('GetHelpList')
    async getHelpList(@Body() body: any) {
        return await this.mobileAppService.getHelpList(body);
    }

    @Post('Get_TableFieldswithClause')
    async getTableFieldsWithClause(@Body() body: any) {
        return await this.mobileAppService.getTableFieldsWithClause(body);
    }

    @Post('getSpData')
    async getSpData(@Body() body: any) {
        return await this.mobileAppService.getSpData(body);
    }

    @Post('insertData')
    async insertData(@Body() body: any) {
        return await this.mobileAppService.insertData(body);
    }

    @Post('appMenus')
    async appMenus(@Body() body: any) {
        return await this.mobileAppService.appMenus(body);
    }

    @Post('updateAddress')
    async updateAddress(@Body() body: any) {
        return await this.mobileAppService.updateAddress(body);
    }

    // ─── Leaves & Approvals ────────────────────────────────────────────────────
    @Post('Sel_ApprovalTransactionsPay')
    async selApprovalTransactionsPay(@Body() body: any) {
        return await this.mobileAppService.selApprovalTransactionsPay(body);
    }

    @Post('getLeaveApprovalList')
    async getLeaveApprovalList(@Body() body: any) {
        return await this.mobileAppService.getLeaveApprovalList(body);
    }

    @Post('transactions/approveleave')
    async approveLeave(@Body() body: any) {
        return await this.mobileAppService.approveLeave(body);
    }

    @Post('transactions/leaveapp')
    async leaveApp(@Body() body: any) {
        return await this.mobileAppService.leaveApp(body);
    }

    @Post('transactions/getLeaveStatus')
    async getLeaveStatus(@Body() body: any) {
        return await this.mobileAppService.getLeaveStatus(body);
    }

    // ─── Advance Salary ────────────────────────────────────────────────────────
    @Post('insAdvanceGiven')
    async insAdvanceGiven(@Body() body: any) {
        return await this.mobileAppService.insAdvanceGiven(body);
    }

    @Post('getPendingAdvances')
    async getPendingAdvances(@Body() body: any) {
        return await this.mobileAppService.getPendingAdvances(body);
    }

    @Post('approveAdvance')
    async approveAdvance(@Body() body: any) {
        return await this.mobileAppService.approveOrRejectAdvance(body, true);
    }

    @Post('rejectAdvance')
    async rejectAdvance(@Body() body: any) {
        return await this.mobileAppService.approveOrRejectAdvance(body, false);
    }

    // ─── Attendance & Dashboard ────────────────────────────────────────────────
    @Post('Get_Attendance_EmpWise')
    async getAttendanceEmpWise(@Body() body: any) {
        return await this.mobileAppService.getAttendanceEmpWise(body);
    }

    @Post('depWiseCount')
    async depWiseCount(@Body() body: any) {
        return await this.mobileAppService.depWiseCount(body);
    }

    @Post('dailyAttendaceDateWise')
    async dailyAttendaceDateWise(@Body() body: any) {
        return await this.mobileAppService.dailyAttendaceDateWise(body);
    }

    @Post('dailyAttendaceDateWisenameP')
    async dailyAttendaceDateWisenameP(@Body() body: any) {
        return await this.mobileAppService.dailyAttendaceDateWisenameP(body);
    }

    @Post('dailyAttendaceDateWisenameA')
    async dailyAttendaceDateWisenameA(@Body() body: any) {
        return await this.mobileAppService.dailyAttendaceDateWisenameA(body);
    }

    @Post('summary')
    async getSummary(@Body() body: any) {
        return await this.mobileAppService.getAttendanceSummary(body);
    }

    @Post('admin/empDashbord')
    async empDashbord(@Body() body: any) {
        return await this.mobileAppService.employeeDash(body);
    }

    @Post('admin/empabcount')
    async empabcount(@Body() body: any) {
        return await this.mobileAppService.empAbCount(body);
    }

    // ─── Material Requisition (Payroll 2.0) ──────────────────────────────────
    @Post('material-requisition/save')
    async saveMaterialRequisition(@Body() body: any) {
        return await this.mobileAppService.saveMobileMaterialRequisition(body);
    }

    @Post('material-requisition/doc-list')
    async getMaterialRequisitionDocList(@Body() body: any) {
        return await this.mobileAppService.getMobileRequisitionDocList(body);
    }

    @Get('material-requisition/:reqNo')
    async getMaterialRequisitionDetail(@Param('reqNo') reqNo: string) {
        return await this.mobileAppService.getMobileRequisitionDetail(reqNo);
    }

    @Post('material-requisition/action')
    async actionMaterialRequisition(@Body() body: any) {
        return await this.mobileAppService.actionMobileMaterialRequisition(body);
    }

    // ─── Requisitions ──────────────────────────────────────────────────────────
    @Post('getNaRequisition')
    async getNaRequisition(@Body() body: any) {
        return await this.mobileAppService.getNaRequisition(body);
    }

    @Post('getdSRequisition')
    async getdSRequisition(@Body() body: any) {
        return await this.mobileAppService.getdSRequisition(body);
    }

    // ─── Face Registration ─────────────────────────────────────────────────────
    @Post('face-registration/register')
    async registerFace(@Body() body: any) {
        return await this.mobileAppService.registerFace(body);
    }

    @Get('face-registration/details/:empNo')
    async getRegistrationDetails(@Param('empNo') empNo: string) {
        return await this.mobileAppService.getRegistrationDetails(empNo);
    }

    // ─── Notifications ─────────────────────────────────────────────────────────
    @Public()
    @Post('notification/save_token')
    async saveToken(@Body() body: any) {
        return await this.mobileAppService.saveFcmToken(body);
    }

    @Public()
    @Post('notification/send_push')
    async sendPush(@Body() body: any) {
        return await this.mobileAppService.sendPushNotification(body);
    }

    @Public()
    @Post('notification/mark_read')
    async markRead(@Body() body: any) {
        return await this.mobileAppService.markNotificationAsRead(body);
    }

    @Public()
    @Post('notification/trigger_birthdays')
    async triggerBirthdays() {
        return await this.mobileAppService.triggerBirthdays();
    }

    // ─── Profile Photo ─────────────────────────────────────────────────────────
    @Post('common/signupload')
    @UseInterceptors(
        FilesInterceptor('images', 3, {
            storage: diskStorage({
                destination: (_req, _file, cb) => {
                    const uploadDir = join(process.cwd(), 'uploads');
                    if (!existsSync(uploadDir)) mkdirSync(uploadDir, { recursive: true });
                    cb(null, uploadDir);
                },
                filename: (_req, file, cb) => cb(null, file.originalname),
            }),
        }),
    )
    async uploadProfilePhoto(@UploadedFiles() files: Express.Multer.File[], @Body() body: any) {
        return await this.mobileAppService.processProfilePhotos(files, body?.vibhagName || 'profile');
    }

    @Get('common/profilephoto/:empNo')
    getProfilePhoto(@Param('empNo') empNo: string) {
        return this.mobileAppService.getProfilePhotoBase64(empNo);
    }
}
