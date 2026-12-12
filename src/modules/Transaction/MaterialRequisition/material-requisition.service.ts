import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CNFTRANTYPES } from '../../../Entity/CNFTRANTYPES.entity';
import { TRNMATERIALREQH } from '../../../Entity/TRNMATERIALREQH.entity';
import { TRNMATERIALREQD } from '../../../Entity/TRNMATERIALREQD.entity';
import { TRNMATERIALREQAPPROVAL } from '../../../Entity/TRNMATERIALREQAPPROVAL.entity';
import { TRNMATERIALREQH_CONST } from '../../../TableClasses/Pay/TRNMATERIALREQH';
import { buildNotificationInsertSql } from '../../MobileApp/mobile-app-db.helper';
import { FcmService } from '../../../libs/Fcm/fcm.service';

export interface MaterialReqItemDto {
    MATERIAL_NAME: string;
    QTY: number;
    UNIT?: string;
    REQUIRED_DATE?: string;
    PURPOSE?: string;
}

export interface SaveMaterialReqDto {
    REQ_NO?: string | number;
    TRAN_DATE?: string;
    EMP_NO: number;
    REMARK?: string;
    USER_LOGIN?: string;
    ITEMS: MaterialReqItemDto[];
}

export interface ActionMaterialReqDto {
    REQ_NO: string | number;
    APPROVAL_LEVEL: number; // 1 = HOD, 2 = HR, 3 = Management
    ACTION: 'APPROVE' | 'REJECT';
    EMP_NO?: number;
    USER_LOGIN?: string;
    REMARK?: string;
}

@Injectable()
export class MaterialRequisitionService {
    constructor(
        private readonly dataSource: DataSource,
        private readonly fcm: FcmService,
    ) { }

    private formatSysDateTime(date = new Date()): string {
        const pad = (n: number) => n.toString().padStart(2, '0');
        return (
            date.getFullYear().toString() +
            pad(date.getMonth() + 1) +
            pad(date.getDate()) +
            pad(date.getHours()) +
            ':' +
            pad(date.getMinutes()) +
            ':' +
            pad(date.getSeconds())
        );
    }

    private formatSysDate(date = new Date()): string {
        const pad = (n: number) => n.toString().padStart(2, '0');
        return date.getFullYear().toString() + pad(date.getMonth() + 1) + pad(date.getDate());
    }

    // ─── Notifications (NOTIFICATION table, user-wise via [TO] = EMP_NO) ─────────
    // Approvers come from CNFREPORTH/D (REPORT_CODE 450001): SR_NO = level, AC_CODE = designation.
    // Every active employee holding a mapped designation is notified for that level.
    private static readonly APPROVAL_REPORT_CODE = 450001;
    private static readonly NOTIF_TYPE = 'REQUISITION';
    private static readonly ROUTE_APPLICANT = '/pages/requisition';
    private static readonly ROUTE_APPROVER = '/pages/requisition?tab=approval';

    private async getApproverEmpNos(level: number): Promise<string[]> {
        const rows = await this.dataSource.query(
            `SELECT DISTINCT E.EMP_NO
             FROM MSTEMPLOYEE E
             INNER JOIN CNFREPORTD D ON D.AC_CODE = E.DESIGNATION_CODE AND D.STATUS_CODE = 0
             INNER JOIN CNFREPORTH H ON H.REPORT_CODE = D.REPORT_CODE AND H.CODE = D.CODE AND H.STATUS_CODE = 0
             WHERE H.REPORT_CODE = @0 AND H.SR_NO = @1 AND E.STATUS_CODE = 0`,
            [MaterialRequisitionService.APPROVAL_REPORT_CODE, Number(level)],
        );
        return (rows || []).map((r: any) => String(r.EMP_NO).trim()).filter(Boolean);
    }

    private async getLevelName(level: number): Promise<string> {
        const fallback: Record<number, string> = { 1: 'HOD', 2: 'HR', 3: 'Management' };
        try {
            const rows = await this.dataSource.query(
                `SELECT TOP 1 NAME FROM CNFREPORTH WHERE REPORT_CODE = @0 AND SR_NO = @1 AND STATUS_CODE = 0`,
                [MaterialRequisitionService.APPROVAL_REPORT_CODE, Number(level)],
            );
            return (rows?.[0]?.NAME || '').toString().trim() || fallback[level] || `Level ${level}`;
        } catch {
            return fallback[level] || `Level ${level}`;
        }
    }

    private async getEmpName(empNo: number | string): Promise<string> {
        try {
            const rows = await this.dataSource.query(
                `SELECT TOP 1 NAME FROM MSTEMPLOYEE WHERE EMP_NO = @0`,
                [Number(empNo)],
            );
            return (rows?.[0]?.NAME || '').toString().trim();
        } catch {
            return '';
        }
    }

    /** Close pending approval-request notifications (or all notifications on final approval/rejection). */
    private async closeRequisitionNotifications(reqNo: string, closeAll = false) {
        const filter = closeAll
            ? ''
            : `AND UPPER(ISNULL(TITLE, '')) NOT LIKE '%APPROVED%' AND UPPER(ISNULL(TITLE, '')) NOT LIKE '%REJECTED%'`;
        await this.dataSource.query(
            `UPDATE NOTIFICATION SET STATUS_CODE = 1
             WHERE NOTIF_TYPE = @0 AND REF_TRAN_NO = @1 AND STATUS_CODE = 0 ${filter}`,
            [MaterialRequisitionService.NOTIF_TYPE, String(reqNo)],
        );
    }

    private async insertNotification(p: { from: string; to: string; reqNo: string; routeUrl: string; title: string; message: string; sysLogin: string }) {
        await this.dataSource.query(
            buildNotificationInsertSql({
                notifType: MaterialRequisitionService.NOTIF_TYPE,
                from: p.from,
                to: p.to,
                isBroadcast: 0,
                refTranNo: p.reqNo,
                routeUrl: p.routeUrl,
                title: p.title,
                message: p.message,
                sysDateTime: this.formatSysDateTime(),
                sysLogin: (p.sysLogin || 'SYSTEM').substring(0, 10),
            }),
        );
        // Phone push (best-effort, does not delay the API response)
        void this.fcm.pushForNotification({
            to: p.to,
            title: p.title,
            message: p.message,
            notifType: MaterialRequisitionService.NOTIF_TYPE,
            refTranNo: p.reqNo,
            routeUrl: p.routeUrl,
        });
    }

    /** Ask every approver of `level` to act (skips the applicant). Inserts run one by one (ID = MAX+1). */
    private async notifyApprovers(level: number, reqNo: string, applicantEmpNo: string, applicantName: string, sysLogin: string) {
        const levelName = await this.getLevelName(level);
        const approvers = (await this.getApproverEmpNos(level)).filter(e => e !== applicantEmpNo);
        const who = applicantName ? `${applicantName} (${applicantEmpNo})` : applicantEmpNo;
        for (const to of approvers) {
            try {
                await this.insertNotification({
                    from: applicantEmpNo,
                    to,
                    reqNo,
                    routeUrl: MaterialRequisitionService.ROUTE_APPROVER,
                    title: 'Requisition Approval Pending',
                    message: `Material requisition #${reqNo} by ${who} is waiting for your ${levelName} approval.`,
                    sysLogin,
                });
            } catch (e: any) {
                console.error(`[Requisition] Notification to ${to} for #${reqNo} failed:`, e?.message);
            }
        }
    }

    private async notifyOnSubmit(reqNo: string, applicantEmpNo: string, statusCode: number, sysLogin: string) {
        try {
            const applicantName = await this.getEmpName(applicantEmpNo);
            if (statusCode === TRNMATERIALREQH_CONST.STATUS_APPROVED) {
                // No approval configured: approved straight away
                await this.insertNotification({
                    from: applicantEmpNo,
                    to: applicantEmpNo,
                    reqNo,
                    routeUrl: MaterialRequisitionService.ROUTE_APPLICANT,
                    title: 'Requisition Approved',
                    message: `Your material requisition #${reqNo} has been approved.`,
                    sysLogin,
                });
                return;
            }

            const firstLevelName = await this.getLevelName(1);
            await this.insertNotification({
                from: applicantEmpNo,
                to: applicantEmpNo,
                reqNo,
                routeUrl: MaterialRequisitionService.ROUTE_APPLICANT,
                title: 'Requisition Submitted',
                message: `Your material requisition #${reqNo} has been submitted and is pending ${firstLevelName} approval.`,
                sysLogin,
            });
            await this.notifyApprovers(1, reqNo, applicantEmpNo, applicantName, sysLogin);
        } catch (e: any) {
            console.error(`[Requisition] Submit notifications for #${reqNo} failed:`, e?.message);
        }
    }

    private async notifyOnAction(
        reqNo: string,
        applicantEmpNo: string,
        actedLevel: number,
        nextStatus: number,
        actorEmpNo: string,
        remark: string,
        sysLogin: string,
    ) {
        try {
            await this.closeRequisitionNotifications(reqNo, false);

            const actedLevelName = await this.getLevelName(actedLevel);
            const actorName = actorEmpNo ? await this.getEmpName(actorEmpNo) : '';
            const by = actorName || actorEmpNo || actedLevelName;
            const remarkText = remark ? ` Remark: ${remark}` : '';
            const from = actorEmpNo || 'HRMS';

            if (nextStatus === TRNMATERIALREQH_CONST.STATUS_REJECTED) {
                await this.insertNotification({
                    from, to: applicantEmpNo, reqNo, sysLogin,
                    routeUrl: MaterialRequisitionService.ROUTE_APPLICANT,
                    title: 'Requisition Rejected',
                    message: `Your material requisition #${reqNo} was rejected by ${by} (${actedLevelName}).${remarkText}`,
                });
                return;
            }

            if (nextStatus === TRNMATERIALREQH_CONST.STATUS_APPROVED) {
                const now = new Date();
                const pad = (n: number) => String(n).padStart(2, '0');
                const approvedAt = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
                const itemRows: any[] = await this.dataSource.query(
                    `SELECT MATERIAL_NAME, QTY, UNIT FROM TRNMATERIALREQD WHERE REQ_NO = @0 ORDER BY SR_NO ASC`,
                    [Number(reqNo)],
                );
                const itemsText = (itemRows || []).length > 0
                    ? itemRows
                        .map((it: any) => `- Material: ${it.MATERIAL_NAME || '-'} | Qty: ${it.QTY ?? 0}${it.UNIT ? ' ' + it.UNIT : ''}`)
                        .join('\n')
                    : '- Material: - | Qty: -';
                const detailedMsg = [
                    `Requisition #${reqNo} approved by ${by} (${actedLevelName})`,
                    itemsText,
                    `- Remark: ${remark || '-'}`,
                    `- Date: ${approvedAt}`,
                ].join('\n');
                await this.insertNotification({
                    from, to: applicantEmpNo, reqNo, sysLogin,
                    routeUrl: MaterialRequisitionService.ROUTE_APPLICANT,
                    title: 'Requisition Approved',
                    message: detailedMsg,
                });
                return;
            }

            // Intermediate approval: tell the applicant, then ask the next level
            const nextLevel = nextStatus - 20; // 22 -> 2 (HR), 23 -> 3 (Management)
            const nextLevelName = await this.getLevelName(nextLevel);
            await this.insertNotification({
                from, to: applicantEmpNo, reqNo, sysLogin,
                routeUrl: MaterialRequisitionService.ROUTE_APPLICANT,
                title: `Requisition Approved by ${actedLevelName}`,
                message: `Your material requisition #${reqNo} was approved by ${by} (${actedLevelName}) and is now pending ${nextLevelName} approval.${remarkText}`,
            });
            const applicantName = await this.getEmpName(applicantEmpNo);
            await this.notifyApprovers(nextLevel, reqNo, applicantEmpNo, applicantName, sysLogin);
        } catch (e: any) {
            console.error(`[Requisition] Action notifications for #${reqNo} failed:`, e?.message);
        }
    }

    async getConfig(
        tranType = TRNMATERIALREQH_CONST.TRAN_TYPE,
        tranSubType = TRNMATERIALREQH_CONST.TRAN_SUBTYPE,
    ) {
        const repo = this.dataSource.getRepository(CNFTRANTYPES);
        const cfg = await repo.findOne({
            where: { TRAN_TYPE: tranType, TRAN_SUBTYPE: tranSubType },
        });
        return (
            cfg ?? {
                TRAN_TYPE: tranType,
                TRAN_SUBTYPE: tranSubType,
                NAME: 'Material Requisition',
                APPROVAL_REQUIRED: 1,
                APPROVAL_LEVEL: 3,
            }
        );
    }

    async getEmployees() {
        return this.dataSource.query(
            `SELECT EMP_NO, NAME FROM MSTEMPLOYEE WHERE STATUS_CODE = 0 ORDER BY NAME`,
        );
    }

    async saveRequisition(dto: SaveMaterialReqDto) {
        if (!dto.EMP_NO) {
            throw new BadRequestException('EMP_NO is required.');
        }
        if (!dto.ITEMS || dto.ITEMS.length === 0) {
            throw new BadRequestException('At least one material item is required.');
        }

        const cfg = await this.getConfig();
        const approvalRequired = Number(cfg.APPROVAL_REQUIRED ?? 1);
        const approvalLevel = Number(cfg.APPROVAL_LEVEL ?? 3);

        // .NET formula: if APPROVAL_REQUIRED = 0 -> 0 else 20 + 0 + 1 = 21
        const initialStatus =
            approvalRequired === 0 || approvalLevel <= 0
                ? TRNMATERIALREQH_CONST.STATUS_APPROVED
                : TRNMATERIALREQH_CONST.STATUS_PENDING_HOD;

        const nowDateTime = this.formatSysDateTime();
        const tranDate = dto.TRAN_DATE || this.formatSysDate();
        const userLogin = (dto.USER_LOGIN || 'SYSTEM').substring(0, 10);

        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        try {
            let savedHeader: TRNMATERIALREQH;
            const isEdit = dto.REQ_NO !== undefined && dto.REQ_NO !== null && Number(dto.REQ_NO) > 0;

            if (!isEdit) {
                const header = queryRunner.manager.create(TRNMATERIALREQH, {
                    TRAN_TYPE: TRNMATERIALREQH_CONST.TRAN_TYPE,
                    TRAN_SUBTYPE: TRNMATERIALREQH_CONST.TRAN_SUBTYPE,
                    TRAN_DATE: tranDate,
                    EMP_NO: Number(dto.EMP_NO),
                    REMARK: dto.REMARK || '',
                    STATUS_CODE: initialStatus,
                    SYSADD_DATETIME: nowDateTime,
                    SYSADD_LOGIN: userLogin,
                    SYSCHNG_DATETIME: nowDateTime,
                    SYSCHNG_LOGIN: userLogin,
                });
                savedHeader = await queryRunner.manager.save(TRNMATERIALREQH, header);
            } else {
                const existing = await queryRunner.manager.findOne(TRNMATERIALREQH, {
                    where: { REQ_NO: String(dto.REQ_NO) },
                });
                if (!existing) {
                    throw new NotFoundException(`Requisition #${dto.REQ_NO} not found.`);
                }
                if (existing.STATUS_CODE !== TRNMATERIALREQH_CONST.STATUS_PENDING_HOD) {
                    throw new BadRequestException('Only pending Level 1 (HOD) requisitions can be edited.');
                }
                existing.TRAN_DATE = tranDate;
                existing.EMP_NO = Number(dto.EMP_NO);
                existing.REMARK = dto.REMARK || '';
                existing.SYSCHNG_DATETIME = nowDateTime;
                existing.SYSCHNG_LOGIN = userLogin;

                savedHeader = await queryRunner.manager.save(TRNMATERIALREQH, existing);
                await queryRunner.manager.delete(TRNMATERIALREQD, { REQ_NO: savedHeader.REQ_NO });
            }

            const detailEntities = dto.ITEMS.map((item, idx) =>
                queryRunner.manager.create(TRNMATERIALREQD, {
                    REQ_NO: savedHeader.REQ_NO,
                    SR_NO: idx + 1,
                    MATERIAL_NAME: item.MATERIAL_NAME,
                    QTY: Number(item.QTY || 0),
                    UNIT: item.UNIT || '',
                    REQUIRED_DATE: item.REQUIRED_DATE || tranDate,
                    PURPOSE: item.PURPOSE || '',
                    STATUS_CODE: savedHeader.STATUS_CODE,
                }),
            );

            await queryRunner.manager.save(TRNMATERIALREQD, detailEntities);
            await queryRunner.commitTransaction();

            // Notify only for a new requisition (an edit stays at the same pending level)
            if (!isEdit) {
                await this.notifyOnSubmit(
                    String(savedHeader.REQ_NO),
                    String(savedHeader.EMP_NO),
                    Number(savedHeader.STATUS_CODE),
                    userLogin,
                );
            }

            return {
                REQ_NO: savedHeader.REQ_NO,
                STATUS_CODE: savedHeader.STATUS_CODE,
                message: 'Requisition saved successfully.',
            };
        } catch (err) {
            await queryRunner.rollbackTransaction();
            throw err;
        } finally {
            await queryRunner.release();
        }
    }

    async getList(filters: { empNo?: number; statusCode?: number }) {
        let sql = `
            SELECT
                H.REQ_NO,
                H.TRAN_TYPE,
                H.TRAN_SUBTYPE,
                H.TRAN_DATE,
                H.EMP_NO,
                ISNULL(E.NAME, '') AS EMP_NAME,
                H.REMARK,
                H.STATUS_CODE,
                H.SYSADD_DATETIME,
                H.SYSADD_LOGIN,
                (SELECT COUNT(1) FROM TRNMATERIALREQD D WHERE D.REQ_NO = H.REQ_NO) AS ITEM_COUNT,
                (SELECT TOP 1 D.MATERIAL_NAME FROM TRNMATERIALREQD D WHERE D.REQ_NO = H.REQ_NO ORDER BY D.SR_NO) AS FIRST_MATERIAL
            FROM TRNMATERIALREQH H
            LEFT JOIN MSTEMPLOYEE E ON H.EMP_NO = E.EMP_NO
            WHERE H.STATUS_CODE <> @0
        `;
        const params: any[] = [TRNMATERIALREQH_CONST.STATUS_DELETED];

        if (filters.empNo) {
            sql += ` AND H.EMP_NO = @${params.length}`;
            params.push(Number(filters.empNo));
        }

        if (filters.statusCode !== undefined && filters.statusCode !== null && !Number.isNaN(filters.statusCode)) {
            sql += ` AND H.STATUS_CODE = @${params.length}`;
            params.push(Number(filters.statusCode));
        }

        sql += ` ORDER BY H.REQ_NO DESC`;
        return this.dataSource.query(sql, params);
    }

    async getReport(filters: { fromDate?: string; toDate?: string; empNo?: number; statusCode?: number }) {
        let sql = `
            SELECT
                H.REQ_NO,
                H.TRAN_DATE,
                H.EMP_NO,
                ISNULL(E.NAME, '') AS EMP_NAME,
                D.SR_NO,
                D.MATERIAL_NAME,
                D.QTY,
                D.REQUIRED_DATE,
                D.PURPOSE,
                H.REMARK,
                H.STATUS_CODE,
                CASE H.STATUS_CODE
                    WHEN 21 THEN 'Pending HOD'
                    WHEN 22 THEN 'Pending HR'
                    WHEN 23 THEN 'Pending Management'
                    WHEN 0 THEN 'Approved'
                    WHEN 11 THEN 'Rejected'
                    ELSE 'Unknown'
                END AS STATUS_TEXT,
                ISNULL((
                    SELECT TOP 1 ISNULL(AE.NAME, A.SYSADD_LOGIN)
                    FROM TRNMATERIALREQAPPROVAL A
                    LEFT JOIN MSTEMPLOYEE AE ON A.EMP_NO = AE.EMP_NO
                    WHERE A.REQ_NO = H.REQ_NO
                    ORDER BY A.SR_NO DESC
                ), '') AS LAST_ACTION_BY,
                ISNULL((
                    SELECT TOP 1 A.REMARK
                    FROM TRNMATERIALREQAPPROVAL A
                    WHERE A.REQ_NO = H.REQ_NO
                    ORDER BY A.SR_NO DESC
                ), '') AS LAST_ACTION_REMARK
            FROM TRNMATERIALREQH H
            INNER JOIN TRNMATERIALREQD D ON H.REQ_NO = D.REQ_NO
            LEFT JOIN MSTEMPLOYEE E ON H.EMP_NO = E.EMP_NO
            WHERE H.STATUS_CODE <> @0
        `;
        const params: any[] = [TRNMATERIALREQH_CONST.STATUS_DELETED];

        if (filters.fromDate) {
            sql += ` AND H.TRAN_DATE >= @${params.length}`;
            params.push(filters.fromDate);
        }
        if (filters.toDate) {
            sql += ` AND H.TRAN_DATE <= @${params.length}`;
            params.push(filters.toDate);
        }
        if (filters.empNo) {
            sql += ` AND H.EMP_NO = @${params.length}`;
            params.push(Number(filters.empNo));
        }
        if (filters.statusCode !== undefined && filters.statusCode !== null && !Number.isNaN(filters.statusCode)) {
            sql += ` AND H.STATUS_CODE = @${params.length}`;
            params.push(Number(filters.statusCode));
        }

        sql += ` ORDER BY H.REQ_NO DESC, D.SR_NO ASC`;
        return this.dataSource.query(sql, params);
    }

    async getById(reqNo: string) {
        const headerRows = await this.dataSource.query(
            `SELECT H.*, ISNULL(E.NAME, '') AS EMP_NAME
             FROM TRNMATERIALREQH H
             LEFT JOIN MSTEMPLOYEE E ON H.EMP_NO = E.EMP_NO
             WHERE H.REQ_NO = @0 AND H.STATUS_CODE <> @1`,
            [reqNo, TRNMATERIALREQH_CONST.STATUS_DELETED],
        );

        if (!headerRows || headerRows.length === 0) {
            throw new NotFoundException(`Requisition #${reqNo} not found.`);
        }

        const items = await this.dataSource.getRepository(TRNMATERIALREQD).find({
            where: { REQ_NO: String(reqNo) },
            order: { SR_NO: 'ASC' },
        });

        const approvals = await this.dataSource.query(
            `SELECT A.*, ISNULL(E.NAME, '') AS APPROVER_NAME
             FROM TRNMATERIALREQAPPROVAL A
             LEFT JOIN MSTEMPLOYEE E ON A.EMP_NO = E.EMP_NO
             WHERE A.REQ_NO = @0
             ORDER BY A.SR_NO ASC`,
            [reqNo],
        );

        const config = await this.getConfig();

        return {
            header: headerRows[0],
            items,
            approvals,
            config,
        };
    }

    async approveOrReject(dto: ActionMaterialReqDto) {
        const reqNo = String(dto.REQ_NO);
        const approvalLevel = Number(dto.APPROVAL_LEVEL);
        if (![1, 2, 3].includes(approvalLevel)) {
            throw new BadRequestException('Invalid APPROVAL_LEVEL (expected 1=HOD, 2=HR, 3=Management).');
        }

        const cfg = await this.getConfig();
        const maxApprovalLevel = Number(cfg.APPROVAL_LEVEL ?? 3);
        const nowDateTime = this.formatSysDateTime();
        const userLogin = (dto.USER_LOGIN || 'SYSTEM').substring(0, 10);

        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        try {
            const header = await queryRunner.manager.findOne(TRNMATERIALREQH, {
                where: { REQ_NO: reqNo },
            });
            if (!header) {
                throw new NotFoundException(`Requisition #${reqNo} not found.`);
            }

            const expectedStatus = 20 + approvalLevel; // 21, 22, 23
            if (header.STATUS_CODE !== expectedStatus) {
                throw new BadRequestException(
                    `Requisition #${reqNo} is at STATUS_CODE ${header.STATUS_CODE}, expected ${expectedStatus} for Level ${approvalLevel}.`,
                );
            }

            let nextStatus: number;
            if (dto.ACTION === 'REJECT') {
                nextStatus = TRNMATERIALREQH_CONST.STATUS_REJECTED; // 11
            } else if (approvalLevel < maxApprovalLevel) {
                nextStatus = 20 + approvalLevel + 1; // 22 (HR) or 23 (Management)
            } else {
                nextStatus = TRNMATERIALREQH_CONST.STATUS_APPROVED; // 0 (Final Approved)
            }

            header.STATUS_CODE = nextStatus;
            header.SYSAPR_DATETIME = nowDateTime;
            header.SYSAPR_LOGIN = userLogin;
            await queryRunner.manager.save(TRNMATERIALREQH, header);

            await queryRunner.manager.update(
                TRNMATERIALREQD,
                { REQ_NO: reqNo },
                { STATUS_CODE: nextStatus },
            );

            const existingLogs = await queryRunner.manager.find(TRNMATERIALREQAPPROVAL, {
                where: { REQ_NO: reqNo },
            });
            const nextSrNo = existingLogs.length + 1;

            const log = queryRunner.manager.create(TRNMATERIALREQAPPROVAL, {
                REQ_NO: reqNo,
                SR_NO: nextSrNo,
                APPROVAL_LEVEL: approvalLevel,
                EMP_NO: dto.EMP_NO ? Number(dto.EMP_NO) : null,
                STATUS_CODE: nextStatus,
                REMARK: dto.REMARK || '',
                SYSADD_DATETIME: nowDateTime,
                SYSADD_LOGIN: userLogin,
            });
            await queryRunner.manager.save(TRNMATERIALREQAPPROVAL, log);

            await queryRunner.commitTransaction();

            await this.notifyOnAction(
                reqNo,
                String(header.EMP_NO),
                approvalLevel,
                nextStatus,
                dto.EMP_NO ? String(dto.EMP_NO) : '',
                (dto.REMARK || '').trim(),
                userLogin,
            );

            return {
                REQ_NO: reqNo,
                STATUS_CODE: nextStatus,
                message: dto.ACTION === 'REJECT' ? 'Requisition rejected.' : 'Requisition approved.',
            };
        } catch (err) {
            await queryRunner.rollbackTransaction();
            throw err;
        } finally {
            await queryRunner.release();
        }
    }

    async deleteRequisition(reqNo: string, userLogin = 'SYSTEM') {
        const nowDateTime = this.formatSysDateTime();
        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        try {
            const header = await queryRunner.manager.findOne(TRNMATERIALREQH, {
                where: { REQ_NO: String(reqNo) },
            });
            if (!header) {
                throw new NotFoundException(`Requisition #${reqNo} not found.`);
            }

            header.STATUS_CODE = TRNMATERIALREQH_CONST.STATUS_DELETED;
            header.SYSCHNG_DATETIME = nowDateTime;
            header.SYSCHNG_LOGIN = userLogin.substring(0, 10);
            await queryRunner.manager.save(TRNMATERIALREQH, header);

            await queryRunner.manager.update(
                TRNMATERIALREQD,
                { REQ_NO: String(reqNo) },
                { STATUS_CODE: TRNMATERIALREQH_CONST.STATUS_DELETED },
            );

            await queryRunner.commitTransaction();

            try {
                await this.closeRequisitionNotifications(String(reqNo));
            } catch (e: any) {
                console.error(`[Requisition] Closing notifications for #${reqNo} failed:`, e?.message);
            }

            return { REQ_NO: reqNo, STATUS_CODE: TRNMATERIALREQH_CONST.STATUS_DELETED, message: 'Requisition deleted.' };
        } catch (err) {
            await queryRunner.rollbackTransaction();
            throw err;
        } finally {
            await queryRunner.release();
        }
    }
}

