import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CNFREPORTH } from '../../../Entity/CNFREPORTH.entity';
import { CNFREPORTD } from '../../../Entity/CNFREPORTD.entity';

export interface SaveReportLinkDto {
    REPORT_CODE: number;
    CODE: number;
    AC_TYPE?: number;
    AC_CATG?: number;
    DESIGNATION_CODES: number[];
    USER_LOGIN?: string;
}

@Injectable()
export class ReportLinkService {
    constructor(private readonly dataSource: DataSource) { }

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

    async getHeaderList(moduleNo?: number) {
        let sql = `
            SELECT
                H.REPORT_CODE,
                H.SR_NO,
                H.CODE,
                H.MODULE_NO,
                ISNULL(M.MODULE_NAME, '') AS MODULE_NAME,
                H.NAME,
                H.AC_TYPE,
                H.TYPE,
                H.SUB_TYPE,
                H.SEGMENT,
                (
                    SELECT COUNT(1)
                    FROM CNFREPORTD D
                    WHERE D.REPORT_CODE = H.REPORT_CODE AND D.CODE = H.CODE AND D.STATUS_CODE = 0
                ) AS LINKED_COUNT
            FROM CNFREPORTH H
            LEFT JOIN USRMSTMODULES M ON H.MODULE_NO = M.MODULE_NO AND M.STATUS_CODE = 0
            WHERE H.STATUS_CODE = 0
        `;
        const params: any[] = [];
        if (moduleNo) {
            sql += ` AND H.MODULE_NO = @${params.length}`;
            params.push(Number(moduleNo));
        }
        sql += ` ORDER BY H.MODULE_NO ASC, H.REPORT_CODE ASC, H.SR_NO ASC`;
        return this.dataSource.query(sql, params);
    }

    async getDesignationsForLink(reportCode: number, code: number) {
        const header = await this.dataSource.getRepository(CNFREPORTH).findOne({
            where: { REPORT_CODE: Number(reportCode), CODE: Number(code), STATUS_CODE: 0 },
        });

        // AC_TYPE: 1 = MSTEMPDESIGNATION, 2 = MSTPAYLEAVES
        const acType = Number(header?.AC_TYPE ?? 1);
        const masterTable = acType === 2 ? 'MSTPAYLEAVES' : 'MSTEMPDESIGNATION';

        const designations = await this.dataSource.query(
            `SELECT
                M.CODE,
                M.NAME,
                CASE WHEN D.AC_CODE IS NOT NULL THEN 1 ELSE 0 END AS IS_LINKED
             FROM ${masterTable} M
             LEFT JOIN CNFREPORTD D
                ON D.AC_CODE = M.CODE
                AND D.REPORT_CODE = @0
                AND D.CODE = @1
                AND D.STATUS_CODE = 0
             WHERE M.STATUS_CODE = 0
             ORDER BY M.NAME ASC`,
            [Number(reportCode), Number(code)],
        );

        return { header, designations };
    }

    async saveReportLink(dto: SaveReportLinkDto) {
        if (!dto.REPORT_CODE || !dto.CODE) {
            throw new BadRequestException('REPORT_CODE and CODE are required.');
        }

        const reportCode = Number(dto.REPORT_CODE);
        const code = Number(dto.CODE);
        const userLogin = (dto.USER_LOGIN || 'ADMIN').substring(0, 10);
        const nowDateTime = this.formatSysDateTime();

        const queryRunner = this.dataSource.createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        try {
            const header = await queryRunner.manager.findOne(CNFREPORTH, {
                where: { REPORT_CODE: reportCode, CODE: code },
            });

            const uniqueCodes = Array.from(new Set((dto.DESIGNATION_CODES || []).map(Number))).filter(
                (n) => !Number.isNaN(n) && n > 0,
            );

            if (reportCode === 450001 && uniqueCodes.length > 0) {
                const placeholders = uniqueCodes.map((_, idx) => `@${idx + 2}`).join(', ');
                const conflicts = await queryRunner.manager.query(
                    `SELECT D.AC_CODE,
                            ISNULL(M.NAME, CAST(D.AC_CODE AS VARCHAR)) AS DESIG_NAME,
                            ISNULL(H.NAME, CAST(D.CODE AS VARCHAR)) AS LEVEL_NAME
                     FROM CNFREPORTD D
                     LEFT JOIN MSTEMPDESIGNATION M
                        ON D.AC_CODE = M.CODE
                     LEFT JOIN CNFREPORTH H
                        ON D.REPORT_CODE = H.REPORT_CODE AND D.CODE = H.CODE
                     WHERE D.REPORT_CODE = @0
                       AND D.CODE <> @1
                       AND D.STATUS_CODE = 0
                       AND D.AC_CODE IN (${placeholders})`,
                    [reportCode, code, ...uniqueCodes],
                );
                if (conflicts?.length > 0) {
                    const details = conflicts
                        .map((c: any) => `${c.DESIG_NAME} (${c.LEVEL_NAME})`)
                        .join(', ');
                    throw new BadRequestException(
                        `Designation(s) already assigned to another level: ${details}. A designation can only be assigned to one level.`,
                    );
                }
            }

            await queryRunner.manager.delete(CNFREPORTD, {
                REPORT_CODE: reportCode,
                CODE: code,
            });

            if (uniqueCodes.length > 0) {
                const rows = uniqueCodes.map((desigCode) =>
                    queryRunner.manager.create(CNFREPORTD, {
                        REPORT_CODE: reportCode,
                        CODE: code,
                        AC_TYPE: dto.AC_TYPE ?? header?.AC_TYPE ?? 1,
                        AC_CODE: desigCode,
                        AC_CATG: dto.AC_CATG ?? header?.SR_NO ?? 0,
                        REF_CODE: 0,
                        STATUS_CODE: 0,
                        SYSADD_DATETIME: nowDateTime,
                        SYSADD_LOGIN: userLogin,
                        SYSCHNG_DATETIME: nowDateTime,
                        SYSCHNG_LOGIN: userLogin,
                        SYS_DATE: nowDateTime,
                        USER_NAME: userLogin,
                    }),
                );
                await queryRunner.manager.save(CNFREPORTD, rows);
            }

            await queryRunner.commitTransaction();
            return {
                REPORT_CODE: reportCode,
                CODE: code,
                LINKED_COUNT: uniqueCodes.length,
                message: 'Approval designation mapping saved successfully.',
            };
        } catch (err) {
            await queryRunner.rollbackTransaction();
            throw err;
        } finally {
            await queryRunner.release();
        }
    }

    async getUserApprovalLevels(empNo: number, reportCode = 450001) {
        if (!empNo) {
            return { empNo: null, designationCode: null, levels: [] };
        }
        const empRows = await this.dataSource.query(
            `SELECT TOP 1 EMP_NO, NAME, DESIGNATION_CODE
             FROM MSTEMPLOYEE
             WHERE EMP_NO = @0 AND STATUS_CODE = 0`,
            [Number(empNo)],
        );
        const emp = empRows?.[0];
        if (!emp || !emp.DESIGNATION_CODE) {
            return { empNo: Number(empNo), designationCode: null, levels: [] };
        }

        const levels = await this.dataSource.query(
            `SELECT
                H.SR_NO AS APPROVAL_LEVEL,
                H.CODE,
                H.NAME AS LEVEL_NAME,
                H.REPORT_CODE,
                D.AC_CODE AS DESIG_CODE
             FROM CNFREPORTH H
             INNER JOIN CNFREPORTD D
                ON H.REPORT_CODE = D.REPORT_CODE AND H.CODE = D.CODE
             WHERE H.REPORT_CODE = @0
               AND D.AC_CODE = @1
               AND H.STATUS_CODE = 0
               AND D.STATUS_CODE = 0
             ORDER BY H.SR_NO ASC`,
            [Number(reportCode), Number(emp.DESIGNATION_CODE)],
        );

        return {
            empNo: Number(empNo),
            empName: emp.NAME,
            designationCode: Number(emp.DESIGNATION_CODE),
            levels,
        };
    }

    async getLeaveAttachmentRequired(reportCode = 250001) {
        const rows = await this.dataSource.query(
            `SELECT
                D.AC_CODE AS LEAVE_CODE,
                ISNULL(L.NAME, '') AS LEAVE_NAME
             FROM CNFREPORTD D
             INNER JOIN CNFREPORTH H
                ON H.REPORT_CODE = D.REPORT_CODE AND H.CODE = D.CODE
             LEFT JOIN MSTPAYLEAVES L
                ON L.CODE = D.AC_CODE
             WHERE D.REPORT_CODE = @0
               AND H.STATUS_CODE = 0
               AND D.STATUS_CODE = 0
             ORDER BY L.NAME ASC`,
            [Number(reportCode)],
        );
        return {
            reportCode: Number(reportCode),
            leaveCodes: rows.map((r: any) => Number(r.LEAVE_CODE)),
            leaves: rows,
        };
    }
}

