import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LeaveAttachmentService } from '../../MobileApp/leave-attachment.service';

/**
 * Leave register for the Payroll 2.0 web: employee + date range, with the app leave attachment.
 * A leave is listed when its leave period (FROM_DATE..TO_DATE) overlaps the selected range.
 */
@Injectable()
export class LeaveRegisterService {
    constructor(
        private readonly dataSource: DataSource,
        private readonly leaveAttach: LeaveAttachmentService,
    ) { }

    async getEmployees() {
        return this.dataSource.query(
            `SELECT EMP_NO, NAME FROM MSTEMPLOYEE WHERE STATUS_CODE = 0 ORDER BY NAME`,
        );
    }

    async getReport(filters: { fromDate?: string; toDate?: string; empNo?: string }) {
        const from = String(filters?.fromDate ?? '').trim();
        const to = String(filters?.toDate ?? '').trim();
        if (!/^\d{8}$/.test(from) || !/^\d{8}$/.test(to)) {
            throw new BadRequestException('From Date and To Date are required (YYYYMMDD).');
        }
        if (to < from) throw new BadRequestException('To Date cannot be before From Date.');
        const empNo = String(filters?.empNo ?? '').trim();
        if (empNo && !/^\d+$/.test(empNo)) throw new BadRequestException('Invalid employee.');

        await this.leaveAttach.ensureTable();

        return this.dataSource.query(
            `SELECT
                CONVERT(VARCHAR(30), H.TRAN_NO)          AS TRAN_NO,
                H.TRAN_DATE,
                CONVERT(VARCHAR(20), H.EMP_NO)             AS EMP_NO,
                ISNULL(E.NAME, '')                         AS EMP_NAME,
                H.LEAVE_TYPE,
                ISNULL(L.NAME, CONVERT(VARCHAR(20), H.LEAVE_TYPE)) AS LEAVE_NAME,
                H.FROM_DATE,
                ISNULL(NULLIF(H.TO_DATE, ''), H.FROM_DATE) AS TO_DATE,
                H.NO_DAYS,
                ISNULL(H.LEAVE_REASON, '')                 AS LEAVE_REASON,
                LTRIM(RTRIM(H.STATUS_CODE))                AS STATUS_CODE,
                ISNULL(AE.NAME, '')                        AS AUTH_PERSON,
                ISNULL(H.SYSCHNG_REMARK, '')               AS REMARK,
                A.ORIGINAL_NAME                            AS ATTACH_NAME,
                A.MIME_TYPE                                AS ATTACH_MIME,
                A.FILE_SIZE                                AS ATTACH_SIZE,
                CASE WHEN A.TRAN_NO IS NULL THEN 0 ELSE 1 END AS HAS_ATTACHMENT
             FROM TRNEMPLEAVEH H
             LEFT JOIN MSTEMPLOYEE E   ON E.EMP_NO = H.EMP_NO
             LEFT JOIN MSTPAYLEAVES L  ON L.CODE = H.LEAVE_TYPE
             OUTER APPLY (
                SELECT TOP 1 AP.EMP_NO FROM TRNLEAVEAPPROVAL AP
                 WHERE AP.TRAN_NO = H.TRAN_NO ORDER BY AP.SR_NO
             ) AP
             LEFT JOIN MSTEMPLOYEE AE  ON AE.EMP_NO = AP.EMP_NO
             OUTER APPLY (
                SELECT TOP 1 X.TRAN_NO, X.ORIGINAL_NAME, X.MIME_TYPE, X.FILE_SIZE
                  FROM TRNEMPLEAVEATTACH X
                 WHERE X.TRAN_NO = CONVERT(VARCHAR(50), H.TRAN_NO) AND X.STATUS_CODE = 0
                 ORDER BY X.SR_NO DESC, X.ID DESC
             ) A
             WHERE H.FROM_DATE <= @1
               AND ISNULL(NULLIF(H.TO_DATE, ''), H.FROM_DATE) >= @0
               AND LTRIM(RTRIM(ISNULL(H.STATUS_CODE, ''))) <> '1'
               AND (@2 = '' OR CONVERT(VARCHAR(20), H.EMP_NO) = @2)
             ORDER BY H.FROM_DATE, E.NAME, H.TRAN_NO`,
            [from, to, empNo],
        );
    }

    getAttachmentFile(tranNo: string) {
        if (!/^\d+$/.test(String(tranNo || ''))) throw new BadRequestException('Invalid leave reference.');
        return this.leaveAttach.getFile(tranNo);
    }
}
