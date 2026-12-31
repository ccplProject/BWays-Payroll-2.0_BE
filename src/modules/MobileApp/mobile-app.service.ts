import { BadRequestException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { getCompanyId, getCompanyUnique } from '../../database/context';
import { getUserDataSource } from '../../database/connection_manager';
import {
    ActionMaterialReqDto,
    MaterialRequisitionService,
    SaveMaterialReqDto,
} from '../Transaction/MaterialRequisition/material-requisition.service';
import { ReportLinkService } from '../Config/ReportLink/report-link.service';
import { FcmService } from '../../libs/Fcm/fcm.service';
import { LeaveAttachmentService } from './leave-attachment.service';
import {
    buildInsertSql,
    buildNotificationInsertSql,
    encrypt3DES,
    escapeSql,
    executeQueryBatch,
    executeSpWithPositionalParams,
    formatSysDateTime,
} from './mobile-app-db.helper';

@Injectable()
export class MobileAppService {
    constructor(
        private readonly dataSource: DataSource,
        @InjectDataSource('userConnection')
        private readonly userDataSource: DataSource,
        private readonly jwtService: JwtService,
        private readonly materialReqService: MaterialRequisitionService,
        private readonly reportLinkService: ReportLinkService,
        private readonly fcm: FcmService,
        private readonly leaveAttach: LeaveAttachmentService,
    ) { }

    private async getActiveUserDs(uniqueKeyOverride?: string | null): Promise<DataSource> {
        const key = uniqueKeyOverride || getCompanyUnique();
        if (key) {
            return await getUserDataSource(key);
        }
        return this.userDataSource;
    }

    private async fetchCompanies(uniqueKey: string): Promise<any[]> {
        const userDs = await getUserDataSource(uniqueKey);
        return await userDs.query(
            `SELECT COMPANY_ID as id, NAME as name, SHORT_NAME as shortName FROM CNFCOMPANY WHERE STATUS_CODE = 0`,
        );
    }

    // ─── Company Validation & Selection ────────────────────────────────────────
    async validateCompanyCode(code: string) {
        if (!code || !code.trim()) {
            return { STATUS_CODE_: 1, MESSAGE: 'Company code cannot be empty.' };
        }

        const upperCode = code.trim().toUpperCase();
        const configPath = path.join(process.cwd(), 'site.config.js');
        let siteConfig: Record<string, any> = {};
        if (fs.existsSync(configPath)) {
            try {
                delete require.cache[require.resolve(configPath)];
                siteConfig = require(configPath) || {};
            } catch (err) {
                console.error('[MobileApp] Error reading site.config.js:', err);
            }
        }

        const configKeys = Object.keys(siteConfig);
        if (configKeys.length === 0) {
            return { STATUS_CODE_: 1, MESSAGE: 'No configuration found in site.config.js. Please contact your administrator.' };
        }

        let uniqueKey: string | null = null;
        let targetCompanyId: string | null = null;
        const sortedKeys = [...configKeys].sort((a, b) => b.length - a.length);
        for (const k of sortedKeys) {
            const upperK = k.toUpperCase();
            if (upperCode.startsWith(upperK + '-')) {
                uniqueKey = k;
                targetCompanyId = upperCode.slice(upperK.length + 1).trim();
                break;
            }
        }

        if (!uniqueKey && upperCode.includes('-')) {
            const sepIdx = upperCode.indexOf('-');
            const potentialKey = upperCode.slice(0, sepIdx).trim();
            const potentialId = upperCode.slice(sepIdx + 1).trim();
            const matchedKey = configKeys.find(k => k.toUpperCase() === potentialKey);
            if (matchedKey) {
                uniqueKey = matchedKey;
                targetCompanyId = potentialId;
            }
        }

        if (!uniqueKey) {
            const exactKey = configKeys.find(k => k.toUpperCase() === upperCode);
            return {
                STATUS_CODE_: 1,
                MESSAGE: exactKey
                    ? 'Please enter company code with ID.'
                    : 'This company code does not exist. If you believe this is incorrect, contact your administrator.',
            };
        }

        if (!targetCompanyId) {
            return { STATUS_CODE_: 1, MESSAGE: 'Please enter company code with ID.' };
        }

        try {
            let companies = await this.fetchCompanies(uniqueKey);
            if (!companies || companies.length === 0) {
                companies = [{ id: '1', name: uniqueKey, shortName: uniqueKey }];
            }

            const matched = companies.find((c: any) =>
                String(c.id).trim().toUpperCase() === targetCompanyId!.toUpperCase() ||
                String(c.name || '').trim().toUpperCase() === targetCompanyId!.toUpperCase() ||
                String(c.shortName || '').trim().toUpperCase() === targetCompanyId!.toUpperCase(),
            );

            if (!matched) {
                return { STATUS_CODE_: 1, MESSAGE: `Company ID '${targetCompanyId}' not found for '${uniqueKey}'.` };
            }

            return {
                STATUS_CODE_: 0,
                companyUnique: uniqueKey,
                selectedCompanyId: String(matched.id),
                selectedCompany: matched,
                companies,
            };
        } catch (error) {
            console.error('[MobileApp] Error fetching companies:', error);
            return {
                STATUS_CODE_: 0,
                companyUnique: uniqueKey,
                selectedCompanyId: targetCompanyId,
                selectedCompany: { id: targetCompanyId, name: targetCompanyId, shortName: targetCompanyId },
                companies: [{ id: targetCompanyId, name: targetCompanyId, shortName: targetCompanyId }],
            };
        }
    }

    async getCompanies(data: any) {
        const uniqueKey = data?.companyUnique || 'DEFAULT';
        try {
            let companies = await this.fetchCompanies(uniqueKey);
            if (!companies || companies.length === 0) {
                companies = [{ id: '1', name: uniqueKey, shortName: uniqueKey }];
            }
            return { STATUS_CODE_: 0, companies };
        } catch (error) {
            return { STATUS_CODE_: 1, MESSAGE: 'Unable to load companies.', companies: [] };
        }
    }

    // ─── Auth: Mobile App Login, Role Code, Change Password ───────────────────
    async appLogin(data: any) {
        const empId = escapeSql((data?.EMP_NO || data?.USER_ID || '').toString().trim());
        const enteredPwd = (data?.PASSWORD || '').toString().trim();
        if (!empId || !enteredPwd) {
            return { STATUS_CODE_: 1, MESSAGE: 'Employee ID and password are required.' };
        }

        const users: any[] = await this.dataSource.query(
            `SELECT * FROM MSTEMPLOYEE WHERE (LTRIM(RTRIM(CAST(EMP_NO AS VARCHAR(50)))) = '${empId}' OR LTRIM(RTRIM(CAST(USER_ID AS VARCHAR(50)))) = '${empId}')`,
        );

        if (!users || users.length === 0) {
            return { STATUS_CODE_: 1, MESSAGE: 'Invalid Emp ID or password' };
        }

        const emp = users[0];
        const encryptedEnteredPwd = encrypt3DES(enteredPwd);
        const dbPwd = (emp.PASSWORD || '').toString().trim();
        const dbLoginPwd = (emp.LOGIN_PASSWORD || '').toString().trim();

        const isMatch =
            dbPwd === encryptedEnteredPwd ||
            dbLoginPwd === encryptedEnteredPwd ||
            dbPwd === enteredPwd ||
            dbLoginPwd === enteredPwd;

        if (!isMatch) {
            return { STATUS_CODE_: 1, MESSAGE: 'Invalid Emp ID or password' };
        }

        const targetCompanyId = (data?.COMPANY_ID || getCompanyId() || emp.COMPANY_ID || '').toString().trim();
        const companyData: any[] = await this.dataSource.query(
            `SELECT COMPANY_ID, SHORT_NAME, NAME, CLIENT_LOGO, ADDRESS1, ADDRESS2 FROM CNFCOMPANY WHERE STATUS_CODE = 0`,
        );

        let selectedCompany =
            companyData?.find((c: any) => String(c.COMPANY_ID).trim() === targetCompanyId) ||
            companyData?.[0] ||
            null;

        if (emp.STATUS_CODE == 0) {
            emp.COMPANY_DETAIL = selectedCompany;
            const payload = { sub: emp.USER_ID || emp.EMP_NO, username: emp.USER_ID || emp.EMP_NO };
            emp.access_token = await this.jwtService.signAsync(payload, { secret: 'BDS', expiresIn: '8h' });
            return { STATUS_CODE_: 0, ...emp };
        } else if (emp.STATUS_CODE == 21) {
            return { STATUS_CODE_: 21, MESSAGE: 'Your Login Credentials Not Approved! Please Contact To HR.' };
        }
        return { STATUS_CODE_: 1, MESSAGE: "You Don't Have Rights To Access This App." };
    }

    async getRoleCode(userId: string) {
        if (!userId) return { isAdmin: false, roles: [] };
        try {
            const userDs = await this.getActiveUserDs();
            const safeUserId = escapeSql(userId);
            const tableCheck: any[] = await userDs.query(`
                SELECT
                    OBJECT_ID('Roles', 'U') AS R1,
                    OBJECT_ID('UserRoles', 'U') AS UR1,
                    OBJECT_ID('USRROLES', 'U') AS R2,
                    OBJECT_ID('USRUSERROLES', 'U') AS UR2
            `);
            const row = tableCheck?.[0] || {};
            const rolesTbl = row.R1 ? 'Roles' : (row.R2 ? 'USRROLES' : null);
            const userRolesTbl = row.UR1 ? 'UserRoles' : (row.UR2 ? 'USRUSERROLES' : null);
            if (!rolesTbl || !userRolesTbl) {
                return { isAdmin: userId.toString().toLowerCase() === 'admin', roles: [] };
            }

            const roleData: any[] = await userDs.query(`
                SELECT 'ADMIN_ROLE' as [Type], [CODE] as [Value] FROM [${rolesTbl}] WHERE [NAME] IN ('ADMIN', 'HR', 'HOD')
                UNION ALL
                SELECT 'USER_ROLE' as [Type], [ROLE_CODE] as [Value] FROM [${userRolesTbl}] WHERE [USER_ID] = '${safeUserId}'
            `);

            const adminRoleCodes = (roleData || []).filter(r => r.Type === 'ADMIN_ROLE').map(r => r.Value);
            const userRoleCodes = (roleData || []).filter(r => r.Type === 'USER_ROLE').map(r => r.Value);
            const isAdmin = userRoleCodes.some(code => adminRoleCodes.includes(code));

            return { isAdmin, roles: userRoleCodes };
        } catch (err) {
            console.warn('[MobileApp] getRoleCode fallback:', (err as any)?.message);
            return { isAdmin: userId.toString().toLowerCase() === 'admin', roles: [] };
        }
    }

    async changeEmployeePassword(data: { EMP_NO: any; OLD_PASSWORD: string; NEW_PASSWORD: string }) {
        const empNo = escapeSql((data?.EMP_NO || '').toString().trim());
        const oldPwd = (data?.OLD_PASSWORD || '').toString().trim();
        const newPwd = (data?.NEW_PASSWORD || '').toString().trim();

        if (!empNo || !oldPwd || !newPwd) {
            return { STATUS_CODE_: 1, MESSAGE: 'Employee ID, Old Password, and New Password are required.' };
        }
        if (newPwd.length < 6) {
            return { STATUS_CODE_: 1, MESSAGE: 'New password must be at least 6 characters.' };
        }

        try {
            const emps: any[] = await this.dataSource.query(`
                SELECT * FROM MSTEMPLOYEE
                WHERE (LTRIM(RTRIM(CAST(EMP_NO AS VARCHAR(50)))) = '${empNo}' OR LTRIM(RTRIM(CAST(USER_ID AS VARCHAR(50)))) = '${empNo}')
            `);
            if (!emps || emps.length === 0) {
                return { STATUS_CODE_: 1, MESSAGE: 'Employee record not found.' };
            }

            const emp = emps[0];
            const encryptedOld = encrypt3DES(oldPwd);
            const dbPwd = (emp.PASSWORD || '').toString().trim();
            const dbLoginPwd = (emp.LOGIN_PASSWORD || '').toString().trim();

            const isOldValid =
                dbPwd === encryptedOld ||
                (dbLoginPwd && dbLoginPwd === encryptedOld) ||
                dbPwd === oldPwd ||
                (dbLoginPwd && dbLoginPwd === oldPwd);

            if (!isOldValid) {
                return { STATUS_CODE_: 1, MESSAGE: 'Current (Old) Password is incorrect.' };
            }

            const encryptedNew = encrypt3DES(newPwd);
            const nowFormatted = formatSysDateTime();
            const changeUser = escapeSql((emp.USER_ID || emp.EMP_NO || 'EMP').toString().trim());

            await this.dataSource.query(`
                UPDATE MSTEMPLOYEE
                SET PASSWORD = '${encryptedNew}', SYSCHNG_DATETIME = '${nowFormatted}', SYSCHNG_LOGIN = '${changeUser}'
                WHERE (LTRIM(RTRIM(CAST(EMP_NO AS VARCHAR(50)))) = '${empNo}' OR LTRIM(RTRIM(CAST(USER_ID AS VARCHAR(50)))) = '${empNo}')
            `);

            if (emp.LOGIN_PASSWORD !== undefined) {
                try {
                    await this.dataSource.query(`
                        UPDATE MSTEMPLOYEE SET LOGIN_PASSWORD = '${encryptedNew}'
                        WHERE (LTRIM(RTRIM(CAST(EMP_NO AS VARCHAR(50)))) = '${empNo}' OR LTRIM(RTRIM(CAST(USER_ID AS VARCHAR(50)))) = '${empNo}')
                    `);
                } catch (e: any) {
            console.error('[LeaveApp Notification] failed:', e?.message || e);
        }
            }

            try {
                const userDs = await this.getActiveUserDs();
                const targetUserId = escapeSql(emp.USER_ID || emp.EMP_NO);
                await userDs.query(`UPDATE USERS SET PASSWORD = '${encryptedNew}' WHERE USER_ID = '${targetUserId}'`);
            } catch (e: any) {
            console.error('[LeaveApp Notification] failed:', e?.message || e);
        }

            try {
                const notifSql = buildNotificationInsertSql({
                    notifType: 'SECURITY',
                    from: empNo,
                    to: empNo,
                    routeUrl: '/pages/profile',
                    title: 'Password Updated Successfully',
                    message: 'Your account password has been changed successfully.',
                    sysDateTime: nowFormatted,
                    sysLogin: changeUser,
                });
                await this.dataSource.query(notifSql);
                void this.fcm.pushForNotification({
                    to: empNo, notifType: 'SECURITY', routeUrl: '/pages/profile',
                    title: 'Password Updated Successfully',
                    message: 'Your account password has been changed successfully.',
                });
            } catch (e: any) {
            console.error('[LeaveApp Notification] failed:', e?.message || e);
        }

            return { STATUS_CODE_: 0, MESSAGE: 'Password changed successfully!' };
        } catch (err: any) {
            return { STATUS_CODE_: 1, MESSAGE: 'Failed to update password.', error: err?.message };
        }
    }

    // ─── Common SPs, HelpList, Table Fields, Menus, Address ───────────────────
    async getHelpList(data: any) {
        return await executeSpWithPositionalParams(this.dataSource, 'Get_HelpList', [
            data.COMPANYID,
            data.TableName,
            data.CompanyidColumn,
            data.HelpColumnNames,
            data.HelpColumnFilter,
            data.SortOrder,
            data.ExecFlag,
        ]);
    }

    async getTableFieldsWithClause(data: any) {
        return await executeSpWithPositionalParams(this.dataSource, 'Get_TableFieldswithClause', [
            data.TableName,
            data.OutFields,
            data.Whereclause,
        ]);
    }

    unwrapSqlNationalLiteral(value: any) {
        if (typeof value !== 'string') return value;
        const trimmed = value.trim();
        const match = trimmed.match(/^N'(.*)'$/s);
        return match ? match[1].replace(/''/g, "'") : value;
    }

    async getSpData(data: any) {
        const spName = data?.SPname || data?.name;
        const rawParams = Array.isArray(data?.params) ? data.params : [];
        const params = rawParams.map(this.unwrapSqlNationalLiteral);
        return await executeSpWithPositionalParams(this.dataSource, spName, params, !!data?.multiflag);
    }

    async appMenus(data: any) {
        if (!data?.USER_ID) return { PARRENT: [] };
        try {
            const userDs = await this.getActiveUserDs();
            const isAdmin = data.USER_ID.toString().toLowerCase() === 'admin';

            const tblCheck: any[] = await userDs.query(`
                SELECT
                    OBJECT_ID('MENUS', 'U') AS M1,
                    OBJECT_ID('USRMENUS', 'U') AS M2,
                    OBJECT_ID('USERROLES', 'U') AS UR1,
                    OBJECT_ID('USRUSERROLES', 'U') AS UR2,
                    OBJECT_ID('ROLEACCESS', 'U') AS RA1,
                    OBJECT_ID('USRROLEACCESS', 'U') AS RA2
            `);
            const t = tblCheck?.[0] || {};
            const menuTbl = t.M1 ? 'MENUS' : (t.M2 ? 'USRMENUS' : null);
            if (!menuTbl) return { PARRENT: [] };

            const menus: any[] = await userDs.query(
                `SELECT * FROM [${menuTbl}] WHERE MODULE_NO = 101 AND IS_VISIBLE = 0 ORDER BY SORT_ORDER`,
            );

            let roleAccess: any[] = [];
            const urTbl = t.UR1 ? 'USERROLES' : (t.UR2 ? 'USRUSERROLES' : null);
            const raTbl = t.RA1 ? 'ROLEACCESS' : (t.RA2 ? 'USRROLEACCESS' : null);
            if (!isAdmin && urTbl && raTbl) {
                try {
                    const safeUid = escapeSql(data.USER_ID);
                    const roleData: any[] = await userDs.query(
                        `SELECT ROLE_CODE FROM [${urTbl}] WHERE USER_ID = '${safeUid}' AND ROLE_CODE IN (SELECT ROLE_CODE FROM [${raTbl}] WHERE MODULE_NO = 101)`,
                    );
                    if (roleData && roleData.length > 0) {
                        const rc = escapeSql(roleData[0].ROLE_CODE);
                        roleAccess = await userDs.query(`SELECT MENU_KEY FROM [${raTbl}] WHERE ROLE_CODE = '${rc}'`);
                    }
                } catch (roleErr) {
                    console.warn('[MobileApp] appMenus role lookup skipped:', (roleErr as any)?.message);
                }
            }

            const menuMap = new Map<any, any>();
            menus.forEach(m => menuMap.set(m.MENU_KEY, { ...m }));

            let parentMenus: any[] = [];
            menus.forEach(menu => {
                if (menu.PARENT === 0) {
                    parentMenus.push(menuMap.get(menu.MENU_KEY));
                } else {
                    const parent = menuMap.get(menu.PARENT);
                    if (parent) {
                        if (!parent.subItems) parent.subItems = [];
                        parent.subItems.push(menuMap.get(menu.MENU_KEY));
                    }
                }
            });

            if (!isAdmin && roleAccess.length > 0) {
                const filterMenus = (list: any[]): any[] =>
                    list.filter(menu => {
                        if (menu.MENU_OPTION_TYPE === 11) {
                            return roleAccess.some(r => r.MENU_KEY === menu.MENU_KEY);
                        }
                        if (menu.subItems) {
                            menu.subItems = filterMenus(menu.subItems);
                            if (menu.subItems.length === 0) delete menu.subItems;
                        }
                        return menu.subItems || menu.MENU_OPTION_TYPE !== 11;
                    });
                parentMenus = filterMenus(parentMenus);
            }

            return { PARRENT: parentMenus };
        } catch (err) {
            console.error('[MobileApp] Error in appMenus:', err);
            return { PARRENT: [] };
        }
    }

    async updateAddress(data: any) {
        const addr = escapeSql(data?.ADDRESS1);
        const empNo = escapeSql(data?.EMP_NO);
        return await this.dataSource.query(`UPDATE MSTEMPLOYEE SET ADDRESS1 = N'${addr}' WHERE EMP_NO = '${empNo}'`);
    }

    async insertData(data: any) {
        const sysDate: any[] = await this.dataSource.query(`EXEC Get_SYSDATETIME`);
        const nowStr = sysDate?.[0]?.[''] || formatSysDateTime();

        if (data?.TRNEMPLEAVEH) {
            const h = { ...data.TRNEMPLEAVEH };
            if (!h.TRAN_NO) {
                const trnRes: any[] = await executeSpWithPositionalParams(this.dataSource, 'Get_Next_Trans_No', [
                    h.COMPANY_ID,
                    h.TRAN_TYPE,
                    h.TRAN_SUBTYPE,
                    h.TRAN_SERIES,
                    h.TRAN_DATE,
                    'TRNEMPLEAVEH',
                ]);
                h.TRAN_NO = trnRes?.[0]?.[''];
                h.SYSADD_DATETIME = nowStr;
                h.SYSCHNG_DATETIME = nowStr;
                const sql = await buildInsertSql(this.dataSource, 'TRNEMPLEAVEH', h);
                return sql ? await this.dataSource.query(sql) : true;
            }
            return true;
        }

        if (data?.TRNREQUISITIONH) {
            const h = { ...data.TRNREQUISITIONH };
            if (!h.TRAN_NO) {
                const trnRes: any[] = await executeSpWithPositionalParams(this.dataSource, 'Get_Next_Trans_No', [
                    h.COMPANY_ID,
                    h.TRAN_TYPE,
                    h.TRAN_SUBTYPE,
                    h.TRAN_SERIES,
                    h.TRAN_DATE,
                    'TRNREQUISITIONH',
                ]);
                h.TRAN_NO = trnRes?.[0]?.[''];
            }
            const queries: string[] = [];
            h.SYSADD_DATETIME = nowStr;
            h.SYSCHNG_DATETIME = nowStr;
            const hSql = await buildInsertSql(this.dataSource, 'TRNREQUISITIONH', h);
            if (hSql) queries.push(hSql);

            const items = data.TRNREQUISITIONI || [];
            let sr = 1;
            for (const item of items) {
                const row = {
                    ...item,
                    TRAN_NO: h.TRAN_NO,
                    SR_NO: item.SR_NO || sr++,
                    SYSADD_DATETIME: nowStr,
                    SYSCHNG_DATETIME: nowStr,
                };
                const iSql = await buildInsertSql(this.dataSource, 'TRNREQUISITIONI', row);
                if (iSql) queries.push(iSql);
            }
            return await executeQueryBatch(this.dataSource, queries);
        }

        if (data?.tableName) {
            const sql = await buildInsertSql(this.dataSource, data.tableName, data);
            return sql ? await this.dataSource.query(sql) : true;
        }

        return true;
    }

    // ─── Leave Approval & Transactions ─────────────────────────────────────────
    async selApprovalTransactionsPay(data: any) {
        return await executeSpWithPositionalParams(this.dataSource, 'Sel_ApprovalTransactionsPay', [
            data.CompanyID,
            data.TranType,
            data.StatusCode,
            data.UserId,
        ]);
    }

    async getLeaveApprovalList(data: any) {
        const companyId = escapeSql(data?.CompanyId ? String(data.CompanyId).trim() : '10');
        const statusCode = data?.StatusCode !== undefined ? Number(data.StatusCode) : 21;
        const authorisedCode = escapeSql(data?.AUTHORISED_CODE ? String(data.AUTHORISED_CODE).trim() : '');
        const tranType = data?.TranType ? String(data.TranType).trim() : '10711';
        const chrTrnType = escapeSql(tranType.substring(0, 3));
        const chrSubTrnType = escapeSql(tranType.slice(-2));

        return await this.dataSource.query(`
            SELECT
                CASE TRNEMPLEAVEH.STATUS_CODE WHEN 1 THEN '*' WHEN 11 THEN '**' WHEN 12 THEN '**' WHEN 21 THEN 'na' ELSE '' END AS STATUS,
                CONVERT(VARCHAR, TRNEMPLEAVEH.TRAN_NO) AS TRAN_NO,
                SUBSTRING(CONVERT(VARCHAR, TRNEMPLEAVEH.TRAN_NO), 3, 4) + '-' + SUBSTRING(CONVERT(VARCHAR, TRNEMPLEAVEH.TRAN_NO), 12, 7) AS STRAN_NO,
                TRNEMPLEAVEH.TRAN_SUBTYPE,
                TRNEMPLEAVEH.TRAN_DATE,
                dbo.FORMAT_DATE(TRNEMPLEAVEH.TRAN_DATE) AS PRN_TRANDATE,
                TRNEMPLEAVEH.EMP_NO,
                MSTEMPLOYEE.NAME AS EMP_NAME,
                dbo.FORMAT_DATE(TRNEMPLEAVEH.FROM_DATE) AS PRN_FORMDATE,
                dbo.FORMAT_DATE(TRNEMPLEAVEH.TO_DATE) AS PRN_TODATE,
                TRNEMPLEAVEH.SYSADD_LOGIN AS CREATED_BY,
                dbo.FORMAT_DATE(SUBSTRING(TRNEMPLEAVEH.SYSADD_DATETIME, 1, 8)) AS CREATED_ON,
                SUBSTRING(TRNEMPLEAVEH.SYSADD_DATETIME, 1, 8) AS CREATEDON,
                TRNEMPLEAVEH.SYSCHNG_LOGIN AS CHANGED_BY,
                dbo.FORMAT_DATE(SUBSTRING(TRNEMPLEAVEH.SYSCHNG_DATETIME, 1, 8)) AS CHANGED_ON,
                SUBSTRING(TRNEMPLEAVEH.SYSCHNG_DATETIME, 1, 8) AS CHANGEDON,
                TRNEMPLEAVEH.SYSAPR_LOGIN AS APPROVED_BY,
                TRNEMPLEAVEH.STATUS_CODE
            FROM TRNEMPLEAVEH
            LEFT OUTER JOIN TRNLEAVEAPPROVAL ON TRNEMPLEAVEH.TRAN_NO = TRNLEAVEAPPROVAL.TRAN_NO
            LEFT OUTER JOIN MSTEMPLOYEE ON TRNEMPLEAVEH.EMP_NO = MSTEMPLOYEE.EMP_NO
            WHERE SUBSTRING(CONVERT(VARCHAR, TRNEMPLEAVEH.TRAN_NO), 7, 3) = '${chrTrnType}'
                AND TRNEMPLEAVEH.TRAN_SUBTYPE = '${chrSubTrnType}'
                AND TRNEMPLEAVEH.STATUS_CODE = ${statusCode}
                AND TRNLEAVEAPPROVAL.STATUS_CODE = ${statusCode}
                AND LEFT(TRNEMPLEAVEH.TRAN_NO, 2) = '${companyId}'
                AND (
                    LTRIM(RTRIM(CAST(TRNLEAVEAPPROVAL.EMP_NO AS VARCHAR(50)))) = '${authorisedCode}'
                    OR (
                        (TRNLEAVEAPPROVAL.EMP_NO IS NULL OR LTRIM(RTRIM(CAST(TRNLEAVEAPPROVAL.EMP_NO AS VARCHAR(50)))) = '')
                        AND TRNEMPLEAVEH.EMP_NO IN (
                            SELECT EMP_NO FROM MSTEMPLEAVEAUTH WHERE AUTHORISED_CODE = '${authorisedCode}' AND STATUS_CODE = 0
                        )
                    )
                )
            ORDER BY TRNEMPLEAVEH.TRAN_DATE DESC, TRNEMPLEAVEH.TRAN_NO DESC
        `);
    }

    async approveLeave(data: any) {
        const queryArray: string[] = [];
        const { _TRNEMPLEAVEH, _TRNEMPLEAVEI = [], _TRNLEAVEAPPROVAL = [] } = data || {};
        const sysDate: any[] = await this.dataSource.query(`EXEC Get_SYSDATETIME`);
        const sysDateTime = sysDate?.[0]?.[''] || formatSysDateTime();

        if (_TRNEMPLEAVEH) {
            const tranNo = _TRNEMPLEAVEH.TRAN_NO;
            const sysLogin = _TRNEMPLEAVEH.SYSCHNG_LOGIN;
            queryArray.push(`DELETE FROM TRNEMPLEAVEH WHERE TRAN_NO = '${escapeSql(tranNo)}'`);
            const hSql = await buildInsertSql(this.dataSource, 'TRNEMPLEAVEH', {
                ..._TRNEMPLEAVEH,
                SYSCHNG_DATETIME: sysDateTime,
                SYSCHNG_LOGIN: sysLogin,
            });
            if (hSql) queryArray.push(hSql);

            if (_TRNEMPLEAVEI.length > 0) {
                queryArray.push(`DELETE FROM TRNEMPLEAVEI WHERE TRAN_NO = '${escapeSql(tranNo)}'`);
                let sr = 1;
                for (const item of _TRNEMPLEAVEI) {
                    const sql = await buildInsertSql(this.dataSource, 'TRNEMPLEAVEI', {
                        ...item,
                        TRAN_NO: tranNo,
                        SR_NO: sr++,
                        TRAN_SUBTYPE: _TRNEMPLEAVEH.TRAN_SUBTYPE,
                        TRAN_DATE: _TRNEMPLEAVEH.TRAN_DATE,
                        SYSADD_DATETIME: sysDateTime,
                        SYSADD_LOGIN: sysLogin,
                        STATUS_CODE: _TRNEMPLEAVEH.STATUS_CODE,
                    });
                    if (sql) queryArray.push(sql);
                }
            }

            if (_TRNLEAVEAPPROVAL.length > 0) {
                queryArray.push(`DELETE FROM TRNLEAVEAPPROVAL WHERE TRAN_NO = '${escapeSql(tranNo)}'`);
                let sr = 1;
                for (const item of _TRNLEAVEAPPROVAL) {
                    const sql = await buildInsertSql(this.dataSource, 'TRNLEAVEAPPROVAL', {
                        ...item,
                        TRAN_NO: tranNo,
                        SR_NO: sr++,
                        SYSADD_DATETIME: sysDateTime,
                        SYSADD_LOGIN: sysLogin,
                        STATUS_CODE: _TRNEMPLEAVEH.STATUS_CODE,
                    });
                    if (sql) queryArray.push(sql);
                }
            }
        }

        await executeQueryBatch(this.dataSource, queryArray);

        try {
            const applicantEmp = (_TRNEMPLEAVEH?.EMP_NO || '').toString().trim();
            const status = _TRNEMPLEAVEH?.STATUS_CODE;
            const approverEmp = (_TRNLEAVEAPPROVAL?.[0]?.EMP_NO || _TRNEMPLEAVEH?.SYSCHNG_LOGIN || 'HR').toString().trim();
            const isApproved = status == 0 || status == 22;
            const statusText = isApproved ? 'approved' : 'rejected';
            const leaveNotif = {
                notifType: 'LEAVE',
                refTranNo: String(_TRNEMPLEAVEH?.TRAN_NO || ''),
                routeUrl: '/pages/leave-application-status',
                title: `Leave Application ${isApproved ? 'Approved' : 'Rejected'}`,
                message: `Your leave application (Ref #${_TRNEMPLEAVEH?.TRAN_NO}) has been ${statusText}.`,
            };
            await this.dataSource.query(buildNotificationInsertSql({
                ...leaveNotif,
                from: approverEmp,
                to: applicantEmp,
                sysDateTime,
                sysLogin: approverEmp,
            }));
            void this.fcm.pushForNotification({ ...leaveNotif, to: applicantEmp });
        } catch (e: any) {
            console.error('[LeaveApp Notification] failed:', e?.message || e);
        }

        return true;
    }

    async leaveApp(data: any, file?: Express.Multer.File) {
        const queryArray: string[] = [];
        const { TRNEMPLEAVEH, TRNEMPLEAVEI = [], TRNLEAVEAPPROVAL = [] } = data || {};
        if (!TRNEMPLEAVEH) throw new BadRequestException('Leave details are missing.');

        await this.assertNoOverlappingLeave(TRNEMPLEAVEH);

        // Attachment is mandatory only for leave types listed in CNFREPORTD (REPORT_CODE 250001).
        if (file) this.leaveAttach.validate(file);
        const attachRequired = await this.leaveAttach.isAttachmentRequired(TRNEMPLEAVEH.LEAVE_TYPE);
        if (attachRequired && !file) {
            const existing = TRNEMPLEAVEH.TRAN_NO ? await this.leaveAttach.hasAttachment(TRNEMPLEAVEH.TRAN_NO) : false;
            if (!existing) throw new BadRequestException('An attachment is required for this leave type.');
        }
        const sysDate: any[] = await this.dataSource.query(`EXEC Get_SYSDATETIME`);
        const sysDateTime = sysDate?.[0]?.[''] || formatSysDateTime();

        let tranNo = TRNEMPLEAVEH?.TRAN_NO;
        if (tranNo) {
            queryArray.push(`DELETE FROM TRNEMPLEAVEH WHERE TRAN_NO = '${escapeSql(tranNo)}'`);
            queryArray.push(`DELETE FROM TRNEMPLEAVEI WHERE TRAN_NO = '${escapeSql(tranNo)}'`);
            queryArray.push(`DELETE FROM TRNLEAVEAPPROVAL WHERE TRAN_NO = '${escapeSql(tranNo)}'`);
        } else {
            const temp: any[] = await executeSpWithPositionalParams(this.dataSource, 'Get_Next_Trans_No', [
                TRNEMPLEAVEH.COMPANY_ID,
                TRNEMPLEAVEH.TRAN_TYPE,
                TRNEMPLEAVEH.TRAN_SUBTYPE,
                TRNEMPLEAVEH.TRAN_SERIES,
                TRNEMPLEAVEH.TRAN_DATE,
                'TRNEMPLEAVEH',
            ]);
            tranNo = temp?.[0]?.[''];
        }

        const sysLogin = TRNEMPLEAVEH?.SYSADD_LOGIN || '';
        const hSql = await buildInsertSql(this.dataSource, 'TRNEMPLEAVEH', {
            ...TRNEMPLEAVEH,
            TRAN_NO: tranNo,
            SYSADD_DATETIME: sysDateTime,
            SYSADD_LOGIN: sysLogin,
            SYSCHNG_DATETIME: sysDateTime,
            SYSCHNG_LOGIN: sysLogin,
        });
        if (hSql) queryArray.push(hSql);

        let srI = 1;
        for (const item of TRNEMPLEAVEI) {
            const sql = await buildInsertSql(this.dataSource, 'TRNEMPLEAVEI', {
                ...item,
                TRAN_NO: tranNo,
                SR_NO: srI++,
                TRAN_SUBTYPE: TRNEMPLEAVEH.TRAN_SUBTYPE,
                TRAN_DATE: TRNEMPLEAVEH.TRAN_DATE,
                SYSADD_DATETIME: sysDateTime,
                SYSADD_LOGIN: sysLogin,
                SYSCHNG_DATETIME: sysDateTime,
                SYSCHNG_LOGIN: sysLogin,
                STATUS_CODE: TRNEMPLEAVEH.STATUS_CODE,
            });
            if (sql) queryArray.push(sql);
        }

        let srA = 1;
        for (const item of TRNLEAVEAPPROVAL) {
            const sql = await buildInsertSql(this.dataSource, 'TRNLEAVEAPPROVAL', {
                ...item,
                TRAN_NO: tranNo,
                SR_NO: srA++,
                SYSADD_DATETIME: sysDateTime,
                SYSADD_LOGIN: sysLogin,
                SYSCHNG_DATETIME: sysDateTime,
                SYSCHNG_LOGIN: sysLogin,
                STATUS_CODE: TRNEMPLEAVEH.STATUS_CODE,
            });
            if (sql) queryArray.push(sql);
        }

        let writtenPath: string | undefined;
        if (file) {
            const prepared = await this.leaveAttach.prepare(tranNo, file, sysDateTime, sysLogin);
            writtenPath = prepared.absPath;
            queryArray.push(...prepared.sql);
        }

        try {
            await executeQueryBatch(this.dataSource, queryArray);
        } catch (err) {
            this.leaveAttach.removeWritten(writtenPath);
            throw err;
        }

        // Notify ONLY the selected authorized employee (dropdown selection), never other MSTEMPLEAVEAUTH users.
        try {
            const selectedApprover = String(
                TRNLEAVEAPPROVAL?.[0]?.EMP_NO ?? TRNEMPLEAVEI?.[0]?.REF_EMPNO ?? '',
            ).trim();
            const applicantEmp = String(TRNEMPLEAVEH?.EMP_NO ?? '').trim();
            if (selectedApprover && selectedApprover !== applicantEmp) {
                const empRows: any[] = await this.dataSource.query(
                    `SELECT TOP 1 NAME FROM MSTEMPLOYEE WHERE EMP_NO = @0`,
                    [Number(applicantEmp) || applicantEmp],
                );
                const applicantName = String(empRows?.[0]?.NAME || `Emp #${applicantEmp}`).trim();
                const notif = {
                    notifType: 'LEAVE',
                    refTranNo: String(tranNo || ''),
                    routeUrl: '/pages/approval',
                    title: 'Leave Approval Request',
                    message: `${applicantName} applied for leave (${TRNEMPLEAVEH?.NO_DAYS || 1} day(s)). Tap to review.`,
                };
                await this.dataSource.query(buildNotificationInsertSql({
                    ...notif,
                    from: applicantEmp || 'HRMS',
                    to: selectedApprover,
                    isBroadcast: 0,
                    sysDateTime,
                    sysLogin: sysLogin || applicantEmp || 'HRMS',
                }));
                void this.fcm.pushForNotification({ ...notif, to: selectedApprover });
            }
        } catch (e: any) {
            console.error('[LeaveApp Notification] failed:', e?.message || e);
        }

        return { success: true, TRAN_NO: tranNo };
    }

    /**
     * Blocks a second leave for days that already have a pending (21/22/23) or approved (0) leave
     * of the same employee. Rejected / deleted leaves do not block. On edit, the leave itself is ignored.
     */
    private async assertNoOverlappingLeave(h: any) {
        const empNo = String(h?.EMP_NO ?? '').trim();
        const from = String(h?.FROM_DATE ?? '').trim();
        const to = String(h?.TO_DATE ?? '').trim() || from;
        if (!/^\d+$/.test(empNo) || !/^\d{8}$/.test(from) || !/^\d{8}$/.test(to)) {
            throw new BadRequestException('Employee and leave dates are required.');
        }
        if (to < from) throw new BadRequestException('To Date cannot be before From Date.');

        const ownTranNo = String(h?.TRAN_NO ?? '').trim();
        const rows: any[] = await this.dataSource.query(
            `SELECT TOP 1 CONVERT(VARCHAR(30), TRAN_NO) AS TRAN_NO, FROM_DATE, TO_DATE, STATUS_CODE
               FROM TRNEMPLEAVEH
              WHERE EMP_NO = @0
                AND LTRIM(RTRIM(STATUS_CODE)) IN ('0', '21', '22', '23')
                AND FROM_DATE <= @2
                AND ISNULL(NULLIF(TO_DATE, ''), FROM_DATE) >= @1
                AND (@3 = '' OR CONVERT(VARCHAR(30), TRAN_NO) <> @3)
              ORDER BY FROM_DATE`,
            [Number(empNo), from, to, /^\d+$/.test(ownTranNo) ? ownTranNo : ''],
        );
        const hit = rows?.[0];
        if (!hit) return;

        const fmt = (d: any) => {
            const v = String(d || '');
            return /^\d{8}$/.test(v) ? `${v.slice(6, 8)}-${v.slice(4, 6)}-${v.slice(0, 4)}` : v;
        };
        const state = String(hit.STATUS_CODE).trim() === '0' ? 'approved' : 'pending';
        const range = hit.FROM_DATE === hit.TO_DATE || !hit.TO_DATE
            ? fmt(hit.FROM_DATE)
            : `${fmt(hit.FROM_DATE)} to ${fmt(hit.TO_DATE)}`;
        throw new BadRequestException(
            `You already have a ${state} leave for ${range} (Ref #${hit.TRAN_NO}). Leave dates cannot overlap.`,
        );
    }

    async getLeaveAttachmentRequired() {
        return this.leaveAttach.getRequiredLeaveTypes();
    }

    async getLeaveAttachment(tranNo: string) {
        return this.leaveAttach.getMeta(tranNo);
    }

    async getLeaveAttachmentFile(tranNo: string) {
        return this.leaveAttach.getFile(tranNo);
    }

    /**
     * Approve / reject a pending leave from the app. Updates TRNEMPLEAVEH, TRNEMPLEAVEI and
     * TRNLEAVEAPPROVAL in one transaction with bound parameters, then notifies the applicant.
     */
    async leaveAction(data: any) {
        const tranNo = String(data?.TRAN_NO ?? '').trim();
        const action = String(data?.ACTION ?? '').trim().toUpperCase();
        if (!/^\d+$/.test(tranNo)) throw new BadRequestException('Invalid leave reference.');
        if (action !== 'APPROVE' && action !== 'REJECT') throw new BadRequestException('Invalid action.');

        const approverEmp = String(data?.APPROVER_EMP ?? '').trim();
        const userId = String(data?.USER_ID ?? approverEmp).trim().slice(0, 50);
        const remark = String(data?.REMARK ?? '').trim().slice(0, 500) || (action === 'APPROVE' ? '--' : '');
        const newStatus = action === 'APPROVE' ? '0' : '11';

        const rows: any[] = await this.dataSource.query(
            `SELECT TOP 1 EMP_NO, LTRIM(RTRIM(STATUS_CODE)) AS STATUS_CODE FROM TRNEMPLEAVEH WHERE TRAN_NO = CONVERT(BIGINT, @0)`,
            [tranNo],
        );
        const leave = rows?.[0];
        if (!leave) throw new BadRequestException('Leave application not found.');
        if (!['21', '22', '23'].includes(String(leave.STATUS_CODE))) {
            throw new BadRequestException('This leave application is already processed.');
        }

        await this.dataSource.query(
            `SET XACT_ABORT ON;
             BEGIN TRAN;
               UPDATE TRNEMPLEAVEH     SET STATUS_CODE = @1, SYSAPR_LOGIN = @2 WHERE TRAN_NO = CONVERT(BIGINT, @0);
               UPDATE TRNEMPLEAVEI     SET STATUS_CODE = @1, SYSAPR_LOGIN = @2 WHERE TRAN_NO = CONVERT(BIGINT, @0);
               UPDATE TRNLEAVEAPPROVAL SET STATUS_CODE = @1, SYSAPR_LOGIN = @2 WHERE TRAN_NO = CONVERT(BIGINT, @0);
               IF COL_LENGTH('TRNLEAVEAPPROVAL', 'REMARK') IS NOT NULL
                 UPDATE TRNLEAVEAPPROVAL SET REMARK = @3 WHERE TRAN_NO = CONVERT(BIGINT, @0);
               IF COL_LENGTH('TRNEMPLEAVEH', 'SYSCHNG_REMARK') IS NOT NULL
                 UPDATE TRNEMPLEAVEH SET SYSCHNG_REMARK = @3 WHERE TRAN_NO = CONVERT(BIGINT, @0);
             COMMIT TRAN;`,
            [tranNo, newStatus, userId, remark],
        );

        // Close pending approval notifications for this leave and notify the applicant (in-app + push).
        try {
            await this.dataSource.query(
                `UPDATE NOTIFICATION SET STATUS_CODE = 1 WHERE NOTIF_TYPE = 'LEAVE' AND REF_TRAN_NO = @0 AND STATUS_CODE = 0`,
                [tranNo],
            );
            const sysDate: any[] = await this.dataSource.query(`EXEC Get_SYSDATETIME`);
            const sysDateTime = sysDate?.[0]?.[''] || formatSysDateTime();
            const applicantEmp = String(leave.EMP_NO ?? '').trim();
            const isApproved = action === 'APPROVE';
            const notif = {
                notifType: 'LEAVE',
                refTranNo: tranNo,
                routeUrl: '/pages/leave-application',
                title: `Leave Application ${isApproved ? 'Approved' : 'Rejected'}`,
                message: `Your leave application (Ref #${tranNo}) has been ${isApproved ? 'approved' : 'rejected'}.`,
            };
            if (applicantEmp) {
                await this.dataSource.query(buildNotificationInsertSql({
                    ...notif,
                    from: approverEmp || 'HRMS',
                    to: applicantEmp,
                    sysDateTime,
                    sysLogin: userId || approverEmp || 'HRMS',
                }));
                void this.fcm.pushForNotification({ ...notif, to: applicantEmp });
            }
        } catch (e: any) {
            console.error('[LeaveApp Notification] failed:', e?.message || e);
        }

        return { success: true, TRAN_NO: tranNo, STATUS_CODE: Number(newStatus) };
    }

    /** Soft-delete a pending leave application (sets STATUS_CODE = 1 instead of hard deleting). */
    async deleteLeave(data: any) {
        const tranNo = String(data?.TRAN_NO ?? '').trim();
        if (!/^\d+$/.test(tranNo)) throw new BadRequestException('Invalid leave reference.');

        const rows: any[] = await this.dataSource.query(
            `SELECT TOP 1 LTRIM(RTRIM(STATUS_CODE)) AS STATUS_CODE FROM TRNEMPLEAVEH WHERE TRAN_NO = CONVERT(BIGINT, @0)`,
            [tranNo],
        );
        const leave = rows?.[0];
        if (!leave) throw new BadRequestException('Leave application not found.');
        if (!['21', '22', '23'].includes(String(leave.STATUS_CODE))) {
            throw new BadRequestException('Only pending leave applications can be deleted.');
        }

        await this.dataSource.query(
            `SET XACT_ABORT ON;
             BEGIN TRAN;
               UPDATE TRNEMPLEAVEH     SET STATUS_CODE = 1 WHERE TRAN_NO = CONVERT(BIGINT, @0);
               UPDATE TRNEMPLEAVEI     SET STATUS_CODE = 1 WHERE TRAN_NO = CONVERT(BIGINT, @0);
               UPDATE TRNLEAVEAPPROVAL SET STATUS_CODE = 1 WHERE TRAN_NO = CONVERT(BIGINT, @0);
               UPDATE NOTIFICATION     SET STATUS_CODE = 1 WHERE NOTIF_TYPE = 'LEAVE' AND REF_TRAN_NO = @0 AND STATUS_CODE = 0;
             COMMIT TRAN;`,
            [tranNo],
        );

        return { success: true, TRAN_NO: tranNo, STATUS_CODE: 1 };
    }

    async getLeaveStatus(data: any) {
        return await executeSpWithPositionalParams(this.dataSource, 'Sel_TransactionsPayroll', [
            data.COMPANY_ID,
            10711,
            data.USER_ID,
            data.FROM_DATE,
            data.TO_DATE,
        ]);
    }

    // ─── Advance Salary ────────────────────────────────────────────────────────
    async insAdvanceGiven(data: any) {
        const queryArray: string[] = [];
        const sysDate: any[] = await this.dataSource.query(`EXEC Get_SYSDATETIME`);
        const sysDateTime = sysDate?.[0]?.[''] || formatSysDateTime();
        const header = { ...(data?.TRNPAYLOANPOST || {}) };
        const fixed = { ...(data?.MSTEMPDEDFIXED || {}) };

        if (!header.TRAN_NO) {
            const trnRes: any[] = await executeSpWithPositionalParams(this.dataSource, 'Get_Next_Trans_No', [
                header.COMPANY_ID,
                header.TRAN_TYPE,
                header.TRAN_SUBTYPE,
                header.TRAN_SERIES,
                header.TRAN_DATE,
                'TRNPAYLOANPOST',
            ]);
            header.TRAN_NO = trnRes?.[0]?.[''];
        } else {
            queryArray.push(`DELETE FROM TRNPAYLOANPOST WHERE TRAN_NO = '${escapeSql(header.TRAN_NO)}'`);
            if (fixed.SR_NO && fixed.PAY_HEAD && fixed.EMP_NO) {
                queryArray.push(`DELETE FROM MSTEMPDEDFIXED WHERE SR_NO = '${escapeSql(fixed.SR_NO)}' AND PAY_HEAD = '${escapeSql(fixed.PAY_HEAD)}' AND EMP_NO = '${escapeSql(fixed.EMP_NO)}'`);
            }
        }

        header.SYSADD_DATETIME = sysDateTime;
        header.SYSCHNG_DATETIME = sysDateTime;
        const hSql = await buildInsertSql(this.dataSource, 'TRNPAYLOANPOST', header);
        if (hSql) queryArray.push(hSql);

        if (fixed && Object.keys(fixed).length > 0) {
            fixed.SYSADD_DATETIME = sysDateTime;
            fixed.SYSCHNG_DATETIME = sysDateTime;
            const fSql = await buildInsertSql(this.dataSource, 'MSTEMPDEDFIXED', fixed);
            if (fSql) queryArray.push(fSql);
        }

        const result = await executeQueryBatch(this.dataSource, queryArray);

        try {
            const applicantEmp = String(header?.EMP_NO ?? '').trim();
            if (applicantEmp) {
                const empRows: any[] = await this.dataSource.query(
                    `SELECT TOP 1 NAME FROM MSTEMPLOYEE WHERE EMP_NO = @0`,
                    [Number(applicantEmp) || applicantEmp],
                );
                const applicantName = String(empRows?.[0]?.NAME || `Emp #${applicantEmp}`).trim();
                const notif = {
                    notifType: 'ADVANCE',
                    refTranNo: String(header?.TRAN_NO || ''),
                    routeUrl: '/pages/advance-approval',
                    title: 'Advance Salary Request',
                    message: `${applicantName} requested advance salary of ₹${header?.AMOUNT || 0}. Tap to review.`,
                };
                await this.dataSource.query(buildNotificationInsertSql({
                    ...notif,
                    from: applicantEmp,
                    to: 'HR',
                    isBroadcast: 0,
                    sysDateTime,
                    sysLogin: String(header?.SYSADD_LOGIN || applicantEmp || 'HRMS'),
                }));

                const cnfRows: any[] = await this.dataSource.query(
                    `SELECT TOP 1 REF_VALUE FROM CNFCONSTANT WHERE STATUS_CODE = 0 AND CODE = 1001`,
                );
                const desgList = String(cnfRows?.[0]?.REF_VALUE || '')
                    .split(',')
                    .map(s => s.trim())
                    .filter(Boolean);
                if (desgList.length > 0) {
                    const hrRows: any[] = await this.dataSource.query(
                        `SELECT EMP_NO FROM MSTEMPLOYEE WHERE STATUS_CODE = 0 AND CAST(DESIGNATION_CODE AS VARCHAR(50)) IN (${desgList.map((_, i) => `@${i}`).join(',')})`,
                        desgList,
                    );
                    const hrEmps = (hrRows || []).map(r => String(r.EMP_NO || '').trim()).filter(e => e && e !== applicantEmp);
                    if (hrEmps.length > 0) {
                        void this.fcm.pushToEmployees(hrEmps, {
                            title: notif.title,
                            body: notif.message,
                            data: { route: notif.routeUrl, NOTIF_TYPE: 'ADVANCE', REF_TRAN_NO: notif.refTranNo },
                        });
                    }
                }
            }
        } catch (e: any) {
            console.error('[Advance Notification] failed:', e?.message || e);
        }

        return result;
    }

    async getPendingAdvances(data: any) {
        const whereClause = data?.STATUS_CODE !== undefined ? `WHERE T.STATUS_CODE = '${escapeSql(data.STATUS_CODE)}'` : '';
        return await this.dataSource.query(`
            SELECT
                T.TRAN_NO,
                SUBSTRING(CONVERT(VARCHAR, T.TRAN_NO), 3, 4) + '-' + SUBSTRING(CONVERT(VARCHAR, T.TRAN_NO), 12, 7) AS STRAN_NO,
                T.TRAN_DATE,
                dbo.FORMAT_DATE(T.TRAN_DATE) AS PRN_TRANDATE,
                T.EMP_NO,
                E.NAME AS EMP_NAME,
                T.PAY_HEAD,
                H.NAME AS PAY_HEAD_NAME,
                T.AMOUNT,
                T.NO_OF_INST,
                ROUND(T.AMOUNT / CASE WHEN ISNULL(T.NO_OF_INST, 1) = 0 THEN 1 ELSE T.NO_OF_INST END, 2) AS INSTALLMENT_AMOUNT,
                T.STATUS_CODE,
                CASE T.STATUS_CODE WHEN 11 THEN '**' WHEN 21 THEN 'na' ELSE '' END AS STATUS,
                T.SYSADD_LOGIN AS CREATED_BY
            FROM TRNPAYLOANPOST T
            INNER JOIN MSTEMPLOYEE E ON T.EMP_NO = E.EMP_NO
            LEFT JOIN CNFPAYERNDEDHEADS H ON T.PAY_HEAD = H.CODE
            ${whereClause}
            ORDER BY T.TRAN_DATE DESC, T.TRAN_NO DESC
        `);
    }

    async approveOrRejectAdvance(data: any, isApprove: boolean) {
        const sysDate: any[] = await this.dataSource.query(`EXEC Get_SYSDATETIME`);
        const sysDateTime = sysDate?.[0]?.[''] || formatSysDateTime();
        const tranNo = escapeSql(data?.TRAN_NO);
        const userId = escapeSql(data?.USER_ID || data?.EMP_NO || 'HR');
        const remark = escapeSql(data?.REMARK || '');

        const q1 = isApprove
            ? `UPDATE TRNPAYLOANPOST SET STATUS_CODE = '0', SYSAPR_LOGIN = '${userId}', SYSAPR_DATETIME = '${sysDateTime}', REMARK = N'${remark}' WHERE TRAN_NO = '${tranNo}'`
            : `UPDATE TRNPAYLOANPOST SET STATUS_CODE = '11', SYSCHNG_LOGIN = '${userId}', SYSCHNG_DATETIME = '${sysDateTime}', REMARK = N'${remark}' WHERE TRAN_NO = '${tranNo}'`;

        const q2 = `UPDATE MSTEMPDEDFIXED SET STATUS_CODE = ${isApprove ? 0 : 1}, SYSCHNG_LOGIN = '${userId}', SYSCHNG_DATETIME = '${sysDateTime}' WHERE EMP_NO IN (SELECT EMP_NO FROM TRNPAYLOANPOST WHERE TRAN_NO = '${tranNo}') AND PAY_HEAD IN (SELECT PAY_HEAD FROM TRNPAYLOANPOST WHERE TRAN_NO = '${tranNo}')`;

        await executeQueryBatch(this.dataSource, [q1, q2]);

        try {
            await this.dataSource.query(
                `UPDATE NOTIFICATION SET STATUS_CODE = 1 WHERE NOTIF_TYPE = 'ADVANCE' AND REF_TRAN_NO = @0 AND STATUS_CODE = 0`,
                [tranNo],
            );
            const advRows: any[] = await this.dataSource.query(
                `SELECT TOP 1 EMP_NO, AMOUNT FROM TRNPAYLOANPOST WHERE TRAN_NO = @0`,
                [tranNo],
            );
            const applicantEmp = String(advRows?.[0]?.EMP_NO ?? '').trim();
            if (applicantEmp) {
                const notif = {
                    notifType: 'ADVANCE',
                    refTranNo: String(tranNo),
                    routeUrl: '/pages/advance-salary',
                    title: `Advance Salary ${isApprove ? 'Approved' : 'Rejected'}`,
                    message: `Your advance salary request (Ref #${tranNo}) has been ${isApprove ? 'approved' : 'rejected'}.`,
                };
                await this.dataSource.query(buildNotificationInsertSql({
                    ...notif,
                    from: userId || 'HR',
                    to: applicantEmp,
                    isBroadcast: 0,
                    sysDateTime,
                    sysLogin: userId || 'HR',
                }));
                void this.fcm.pushForNotification({ ...notif, to: applicantEmp });
            }
        } catch (e: any) {
            console.error('[Advance Action Notification] failed:', e?.message || e);
        }

        return { STATUS_CODE_: 0, MESSAGE: isApprove ? 'Advance Approved' : 'Advance Rejected' };
    }

    // ─── Attendance & Dashboard ────────────────────────────────────────────────
    async getAttendanceEmpWise(data: any) {
        return await this.getHelpList({
            COMPANYID: "''",
            TableName: "'TRNPAYDAILYATT'",
            CompanyidColumn: "''",
            HelpColumnNames: "'TRAN_DATE,MONTH(TRAN_DATE) AS MONTH_NO, IN_TIME, OUT_TIME, PRESENT_DAYS AS STATUS'",
            HelpColumnFilter: `'EMP_NO = ${data.EMP_NO} AND YEAR(TRAN_DATE) = ${data.YEAR}'`,
            SortOrder: "'TRAN_DATE ASC'",
            ExecFlag: '1',
        });
    }

    async depWiseCount(data: any) {
        const deptCode = escapeSql(data?.DEPT_CODE);
        const startDate = escapeSql(data?.startDate);
        const endDate = escapeSql(data?.endDate);
        return await this.dataSource.query(`
            SELECT
                MSTEMPLOYEE.NAME,
                TRNPAYMTHATT.PRESENT_DAYS,
                TRNPAYMTHATT.ABSENT_DAYS,
                TRNPAYMTHATT.LEAVE_DAYS,
                TRNPAYMTHATT.HOLI_DAYS,
                TRNPAYMTHATT.WEEKOFF_DAYS,
                TRNPAYMTHATT.TRAN_DATE,
                dbo.FORMAT_DATE(LEFT(TRNPAYMTHATT.TRAN_DATE, 8)) AS P_TRANDATE
            FROM TRNPAYMTHATT
            INNER JOIN MSTEMPLOYEE ON TRNPAYMTHATT.EMP_NO = MSTEMPLOYEE.EMP_NO
            WHERE MSTEMPLOYEE.DEPT_CODE = '${deptCode}'
              AND TRNPAYMTHATT.TRAN_DATE BETWEEN '${startDate}' AND '${endDate}'
            ORDER BY TRNPAYMTHATT.TRAN_DATE ASC
        `);
    }

    async dailyAttendaceDateWise(body: any) {
        const dt = escapeSql(body?.TRAN_DATE);
        return await this.dataSource.query(`
            SELECT
                MSTEMPDEPARTMENT.CODE,
                MSTEMPDEPARTMENT.NAME,
                ISNULL(SUM(PRESENT_COUNT), 0) AS PRESENT_COUNT,
                ISNULL(SUM(TOT_EMP), 0) - ISNULL(SUM(PRESENT_COUNT), 0) AS ABSENT_COUNT
            FROM MSTEMPDEPARTMENT
            LEFT OUTER JOIN (
                SELECT MSTEMP.DEPT_CODE, SUM(CASE WHEN PRESENT_DAYS = 1 THEN 1 ELSE 0 END) AS PRESENT_COUNT
                FROM TRNPAYDAILYATT
                INNER JOIN (SELECT EMP_NO, DEPT_CODE FROM MSTEMPLOYEE WHERE STATUS_CODE = 0) MSTEMP
                    ON TRNPAYDAILYATT.EMP_NO = MSTEMP.EMP_NO
                WHERE TRAN_DATE = '${dt}' AND TRNPAYDAILYATT.STATUS_CODE = 0
                GROUP BY MSTEMP.DEPT_CODE
            ) TRNPAYDAILYATT ON MSTEMPDEPARTMENT.CODE = TRNPAYDAILYATT.DEPT_CODE
            LEFT OUTER JOIN (
                SELECT DEPT_CODE, COUNT(*) AS TOT_EMP FROM MSTEMPLOYEE WHERE STATUS_CODE = 0 GROUP BY DEPT_CODE
            ) TOT_EMP ON MSTEMPDEPARTMENT.CODE = TOT_EMP.DEPT_CODE
            GROUP BY MSTEMPDEPARTMENT.CODE, MSTEMPDEPARTMENT.NAME
            ORDER BY MSTEMPDEPARTMENT.NAME
        `);
    }

    async dailyAttendaceDateWisenameP(body: any) {
        const dt = escapeSql(body?.TRAN_DATE);
        const code = escapeSql(body?.CODE);
        return await this.dataSource.query(`
            SELECT MSTEMP.EMP_NO, MSTEMP.NAME, MSTEMP.DEPT_CODE, MSTEMPDEPARTMENT.NAME AS DEPARTMENT_NAME, 'Present' AS STATUS
            FROM TRNPAYDAILYATT
            INNER JOIN MSTEMPLOYEE MSTEMP ON TRNPAYDAILYATT.EMP_NO = MSTEMP.EMP_NO
            INNER JOIN MSTEMPDEPARTMENT ON MSTEMP.DEPT_CODE = MSTEMPDEPARTMENT.CODE
            WHERE TRNPAYDAILYATT.TRAN_DATE = '${dt}' AND TRNPAYDAILYATT.PRESENT_DAYS = 1 AND MSTEMP.DEPT_CODE = '${code}'
        `);
    }

    async dailyAttendaceDateWisenameA(body: any) {
        const dt = escapeSql(body?.TRAN_DATE);
        const code = escapeSql(body?.CODE);
        return await this.dataSource.query(`
            SELECT MSTEMP.EMP_NO, MSTEMP.NAME, MSTEMP.DEPT_CODE, MSTEMPDEPARTMENT.NAME AS DEPARTMENT_NAME, 'Absent' AS STATUS
            FROM MSTEMPLOYEE MSTEMP
            INNER JOIN MSTEMPDEPARTMENT ON MSTEMP.DEPT_CODE = MSTEMPDEPARTMENT.CODE
            WHERE MSTEMP.STATUS_CODE = 0 AND MSTEMP.DEPT_CODE = '${code}'
              AND MSTEMP.EMP_NO NOT IN (
                  SELECT EMP_NO FROM TRNPAYDAILYATT WHERE TRAN_DATE = '${dt}' AND PRESENT_DAYS = 1
              )
        `);
    }

    async getAttendanceSummary(data: any = {}) {
        const now = new Date();
        const pad = (n: number) => n.toString().padStart(2, '0');
        const fullDate = escapeSql(
            data?.TRAN_DATE
                ? String(data.TRAN_DATE).replace(/-/g, '')
                : `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`,
        );
        const targetYear = Number(data?.YEAR) || Number(fullDate.substring(0, 4)) || now.getFullYear();
        const month = Number(fullDate.substring(4, 6)) || now.getMonth() + 1;
        const year = Number(fullDate.substring(0, 4)) || now.getFullYear();

        const [attendanceResult, employeeData, birthdayList, retirementList, departmentData, gChart, dChart, jChart, rChart] =
            await Promise.all([
                this.dataSource.query(`
                    SELECT
                        (SELECT COUNT(EMP_NO) FROM MSTEMPLOYEE WHERE STATUS_CODE = 0) AS total_employees,
                        (SELECT ISNULL(SUM(PRESENT_DAYS), 0) FROM TRNPAYDAILYATT WHERE CONVERT(VARCHAR, TRAN_DATE, 112) = '${fullDate}' AND STATUS_CODE = 0) AS total_present,
                        (SELECT COUNT(*) FROM TRNPAYDAILYATT WHERE CONVERT(VARCHAR, TRAN_DATE, 112) = '${fullDate}' AND PRESENT_DAYS = 0.5 AND STATUS_CODE = 0) AS total_half_days,
                        (SELECT COUNT(*) FROM TRNEMPLEAVEH WHERE CONVERT(VARCHAR, TRAN_DATE, 112) = '${fullDate}' AND STATUS_CODE = 0) AS total_leaves
                `),
                this.dataSource.query(`
                    SELECT
                        (SELECT COUNT(*) FROM MSTEMPLOYEE WHERE STATUS_CODE = 0) AS Total_Employees,
                        (SELECT COUNT(*) FROM MSTEMPLOYEE WHERE GENDER IN ('0','M','MALE') AND STATUS_CODE = 0) AS Male_Employees,
                        (SELECT COUNT(*) FROM MSTEMPLOYEE WHERE GENDER IN ('1','F','FEMALE') AND STATUS_CODE = 0) AS Female_Employees,
                        (SELECT COUNT(DISTINCT DEPT_CODE) FROM MSTEMPLOYEE WHERE STATUS_CODE = 0) AS Total_Departments,
                        (SELECT COUNT(DISTINCT GRADE_CODE) FROM MSTEMPLOYEE WHERE STATUS_CODE = 0) AS Total_Grades,
                        (SELECT COUNT(*) FROM MSTEMPLOYEE WHERE STATUS_CODE = 0 AND DATEPART(MONTH, RETIRE_DATE) = ${month} AND DATEPART(YEAR, RETIRE_DATE) = ${year}) AS Current_Month_Retirements
                `),
                this.dataSource.query(`
                    SELECT BIRTH_DATE, EMP_NO, NAME FROM MSTEMPLOYEE
                    WHERE DATEPART(MONTH, BIRTH_DATE) = ${month} AND STATUS_CODE = 0
                    ORDER BY DATEPART(DAY, BIRTH_DATE)
                `),
                this.dataSource.query(`
                    SELECT RETIRE_DATE, NAME, STATUS_CODE FROM MSTEMPLOYEE
                    WHERE STATUS_CODE = 0 AND DATEPART(MONTH, RETIRE_DATE) = ${month} AND DATEPART(YEAR, RETIRE_DATE) = ${year}
                    ORDER BY RETIRE_DATE
                `),
                this.dataSource.query(`SELECT CODE, NAME FROM MSTEMPDEPARTMENT WHERE STATUS_CODE = 0`),
                this.dataSource.query(`
                    SELECT 'Gender_Distribution' AS ChartType, Label, COUNT(*) AS Value
                    FROM (SELECT CASE WHEN GENDER IN ('0','M','MALE') THEN 'Male' WHEN GENDER IN ('1','F','FEMALE') THEN 'Female' ELSE 'Other' END AS Label FROM MSTEMPLOYEE WHERE STATUS_CODE = 0) G
                    GROUP BY Label
                `),
                this.dataSource.query(`
                    SELECT 'Department_Distribution' AS ChartType, D.NAME AS Label, COUNT(E.EMP_NO) AS Value
                    FROM MSTEMPDEPARTMENT D LEFT JOIN MSTEMPLOYEE E ON E.DEPT_CODE = D.CODE AND E.STATUS_CODE = 0
                    GROUP BY D.NAME
                `),
                this.dataSource.query(`
                    SELECT 'Joining_Trend' AS ChartType, YEAR(JOIN_DATE) AS Label, COUNT(EMP_NO) AS Value
                    FROM MSTEMPLOYEE WHERE JOIN_DATE IS NOT NULL AND YEAR(JOIN_DATE) BETWEEN ${targetYear - 3} AND ${targetYear}
                    GROUP BY YEAR(JOIN_DATE)
                `),
                this.dataSource.query(`
                    SELECT 'Retirement_Trend' AS ChartType, YEAR(RETIRE_DATE) AS Label, COUNT(EMP_NO) AS Value
                    FROM MSTEMPLOYEE WHERE RETIRE_DATE IS NOT NULL AND YEAR(RETIRE_DATE) BETWEEN ${targetYear - 3} AND ${targetYear}
                    GROUP BY YEAR(RETIRE_DATE)
                `),
            ]);

        return {
            attendance: attendanceResult?.[0] || {},
            employeeSummary: employeeData?.[0] || {},
            birthdayList: birthdayList || [],
            retirementList: retirementList || [],
            deptdata: departmentData || [],
            charts: [...(gChart || []), ...(dChart || []), ...(jChart || []), ...(rChart || [])],
        };
    }

    async employeeDash(data: any) {
        const now = new Date();
        const pad = (n: number) => n.toString().padStart(2, '0');
        const targetYear = Number(data?.YEAR) || now.getFullYear();
        const currentYM = escapeSql(data?.CURRENT_YM || `${now.getFullYear()}${pad(now.getMonth() + 1)}`);
        const empNo = escapeSql(data?.EMP_NO || '');
        const todayYmd = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
        const yest = new Date(now);
        yest.setDate(yest.getDate() - 1);
        const yestYmd = `${yest.getFullYear()}${pad(yest.getMonth() + 1)}${pad(yest.getDate())}`;

        const [monthlyChart, stats, inOutRows] = await Promise.all([
            this.dataSource.query(`
                SELECT DATENAME(MONTH, TRAN_DATE) AS MonthName, MONTH(TRAN_DATE) AS MonthNum, COUNT(*) AS TotalDays, SUM(PRESENT_DAYS) AS PRESENT_DAYS
                FROM TRNPAYDAILYATT
                WHERE EMP_NO = '${empNo}' AND YEAR(TRAN_DATE) = ${targetYear} AND STATUS_CODE = 0
                GROUP BY DATENAME(MONTH, TRAN_DATE), MONTH(TRAN_DATE)
                ORDER BY MonthNum
            `),
            this.dataSource.query(`
                SELECT
                    COUNT(*) AS TotalDays,
                    SUM(PRESENT_DAYS) AS PresentCount,
                    SUM(CASE WHEN PRESENT_DAYS = 0 THEN 1 ELSE 0 END) AS AbsentCount,
                    SUM(CASE WHEN PRESENT_DAYS = 0.5 THEN 1 ELSE 0 END) AS HalfDayCount,
                    SUM(CASE WHEN SHORT_TIME IS NOT NULL AND SHORT_TIME <> '00:00' THEN 1 ELSE 0 END) AS LateCount,
                    (SELECT COUNT(*) FROM TRNEMPLEAVEH WHERE EMP_NO = '${empNo}' AND LEFT(TRAN_DATE, 6) = '${currentYM}' AND STATUS_CODE = 0) AS LeaveCount
                FROM TRNPAYDAILYATT
                WHERE EMP_NO = '${empNo}' AND LEFT(TRAN_DATE, 6) = '${currentYM}' AND STATUS_CODE = 0
            `),
            this.dataSource.query(`
                SELECT CONVERT(VARCHAR(8), TRAN_DATE, 112) AS YMD, IN_TIME, OUT_TIME
                FROM TRNPAYDAILYATT
                WHERE EMP_NO = '${empNo}'
                  AND CONVERT(VARCHAR(8), TRAN_DATE, 112) IN ('${yestYmd}', '${todayYmd}')
                  AND STATUS_CODE = 0
            `),
        ]);

        const yestRow = (inOutRows || []).find((r: any) => String(r?.YMD || '').trim() === yestYmd);
        const todayRow = (inOutRows || []).find((r: any) => String(r?.YMD || '').trim() === todayYmd);
        const fmtTime = (v: any) => (v != null && String(v).trim() !== '' ? String(v).trim() : '--');

        return {
            chartData: monthlyChart || [],
            stats: stats?.[0] || {},
            inOut: {
                yesterday: { in: fmtTime(yestRow?.IN_TIME), out: fmtTime(yestRow?.OUT_TIME) },
                today: { in: fmtTime(todayRow?.IN_TIME), out: fmtTime(todayRow?.OUT_TIME) },
            },
        };
    }

    async empAbCount(data: any) {
        const empNo = escapeSql(data?.EMP_NO || '');
        const fromDate = escapeSql(data?.FROM_DATE || '');
        const toDate = escapeSql(data?.TO_DATE || '');
        const dateFilter = fromDate && toDate ? `AND T.TRAN_DATE BETWEEN '${fromDate}' AND '${toDate}'` : '';
        return await this.dataSource.query(`
            SELECT
                CASE WHEN T.PRESENT_DAYS = 1 THEN 'P' WHEN T.PRESENT_DAYS = 0.5 THEN 'HD' ELSE 'ABS' END AS PRESENT_STATUS,
                S.NAME AS SHIFT_NAME,
                T.IN_TIME,
                T.OUT_TIME,
                CASE WHEN T.IS_LATEMARK = 1 THEN 'Yes' ELSE 'No' END AS IS_LATEMARK,
                CASE WHEN T.PRESENT_DAYS = 0.5 THEN 'Yes' ELSE 'No' END AS HALFDAY_STATUS,
                T.OT_TIME,
                T.OT_HOURS,
                T.TRAN_DATE
            FROM TRNPAYDAILYATT T
            LEFT JOIN MSTCOMMSHIFT S ON T.SHIFT_CODE = S.CODE
            WHERE T.EMP_NO = '${empNo}' ${dateFilter}
            ORDER BY T.TRAN_DATE DESC
        `);
    }

    // ─── Material Requisition (Payroll 2.0 Sync + Designation Approval) ───────
    async saveMobileMaterialRequisition(body: SaveMaterialReqDto) {
        const toYmd = (v?: string) => (v ? String(v).replace(/-/g, '').trim().slice(0, 8) : undefined);
        const normalized: SaveMaterialReqDto = {
            ...body,
            TRAN_DATE: toYmd(body?.TRAN_DATE),
            ITEMS: (body?.ITEMS || []).map(it => ({
                ...it,
                REQUIRED_DATE: toYmd(it?.REQUIRED_DATE),
            })),
        };
        return await this.materialReqService.saveRequisition(normalized);
    }

    async getMobileRequisitionDocList(body: {
        EMP_NO?: number | string;
        FROM_DATE?: string;
        TO_DATE?: string;
    }) {
        const empNo = Number(body?.EMP_NO || 0);
        const fromDate = body?.FROM_DATE || undefined;
        const toDate = body?.TO_DATE || undefined;

        const [myList, approvalInfo] = await Promise.all([
            empNo ? this.materialReqService.getReport({ fromDate, toDate, empNo }) : Promise.resolve([]),
            empNo ? this.reportLinkService.getUserApprovalLevels(empNo, 450001) : Promise.resolve({ levels: [] as any[] }),
        ]);

        const levels: any[] = approvalInfo?.levels || [];
        const levelStatusMap: Record<number, number> = { 1: 21, 2: 22, 3: 23 };
        const approvalList: any[] = [];

        for (const lvl of levels) {
            const levelNo = Number(lvl.APPROVAL_LEVEL);
            const targetStatus = levelStatusMap[levelNo];
            if (!targetStatus) continue;
            const rows = await this.materialReqService.getList({ statusCode: targetStatus });
            for (const row of rows || []) {
                approvalList.push({
                    ...row,
                    TARGET_APPROVAL_LEVEL: levelNo,
                    TARGET_LEVEL_NAME: lvl.LEVEL_NAME || `Level ${levelNo}`,
                });
            }
        }

        const myListMap = new Map<string, any>();
        for (const row of myList || []) {
            const key = String(row.REQ_NO);
            if (!myListMap.has(key)) {
                myListMap.set(key, {
                    ...row,
                    ITEM_COUNT: 1,
                    FIRST_MATERIAL: row.MATERIAL_NAME || '',
                });
            } else {
                const existing = myListMap.get(key);
                existing.ITEM_COUNT += 1;
            }
        }

        return {
            myList: Array.from(myListMap.values()),
            approvalLevels: levels,
            approvalList,
        };
    }

    async getMobileRequisitionDetail(reqNo: string) {
        return await this.materialReqService.getById(reqNo);
    }

    async actionMobileMaterialRequisition(body: ActionMaterialReqDto) {
        return await this.materialReqService.approveOrReject(body);
    }

    // ─── Requisitions (Legacy Fallback) ────────────────────────────────────────
    async getNaRequisition(data: any) {
        const uid = escapeSql(data?.USER_ID);
        const from = escapeSql(data?.FROM_DATE);
        const to = escapeSql(data?.TO_DATE);
        return await this.dataSource.query(`
            SELECT
                H.TRAN_NO, H.EMP_NO, H.TRAN_DATE, H.PRIORITY,
                CASE WHEN H.PRIORITY = '0' THEN 'HIGH' WHEN H.PRIORITY = '1' THEN 'MEDIUM' WHEN H.PRIORITY = '2' THEN 'LOW' ELSE CAST(H.PRIORITY AS VARCHAR) END AS PRN_PRIORITY,
                H.DEP_CODE, H.REMARK, H.STATUS_CODE,
                SUBSTRING(CONVERT(VARCHAR, H.TRAN_NO), 3, 4) + '-' + SUBSTRING(CONVERT(VARCHAR, H.TRAN_NO), 12, 7) AS STRAN_NO,
                CONVERT(VARCHAR, H.TRAN_DATE, 103) AS PRN_TRANDATE,
                D.NAME AS DEP_NAME
            FROM TRNREQUISITIONH H
            INNER JOIN MSTEMPLOYEE E ON H.EMP_NO = E.EMP_NO
            LEFT JOIN MSTEMPDEPARTMENT D ON H.DEP_CODE = D.CODE
            WHERE E.USER_ID = '${uid}' AND H.TRAN_DATE BETWEEN '${from}' AND '${to}'
            ORDER BY H.TRAN_DATE DESC
        `);
    }

    async getdSRequisition(data: any) {
        const tranNo = escapeSql(data?.TRAN_NO);
        const driver = this.dataSource.driver as any;
        const pool = driver?.master;
        const sql = `
            SELECT H.*, SUBSTRING(CONVERT(VARCHAR, H.TRAN_NO), 3, 4) + '-' + SUBSTRING(CONVERT(VARCHAR, H.TRAN_NO), 12, 7) AS STRAN_NO,
                CASE WHEN H.PRIORITY = 0 THEN 'HIGH' WHEN H.PRIORITY = 1 THEN 'MEDIUM' WHEN H.PRIORITY = 2 THEN 'LOW' ELSE CAST(H.PRIORITY AS VARCHAR) END AS PRIORITY
            FROM TRNREQUISITIONH H WHERE H.TRAN_NO = '${tranNo}';
            SELECT I.* FROM TRNREQUISITIONI I WHERE I.TRAN_NO = '${tranNo}';
            SELECT E.* FROM MSTEMPLOYEE E INNER JOIN TRNREQUISITIONH H ON E.EMP_NO = H.EMP_NO WHERE H.TRAN_NO = '${tranNo}';
            SELECT D.* FROM MSTEMPDEPARTMENT D INNER JOIN MSTEMPLOYEE E ON D.CODE = E.DEPT_CODE INNER JOIN TRNREQUISITIONH H ON E.EMP_NO = H.EMP_NO WHERE H.TRAN_NO = '${tranNo}';
        `;
        if (pool) {
            const res = await pool.request().query(sql);
            return res.recordsets || [];
        }
        return [[]];
    }

    // ─── Face Registration ─────────────────────────────────────────────────────
    async registerFace(data: any) {
        const { empNo, images = {}, deviceInfo = {} } = data || {};
        const registrationDeviceId =
            data.deviceId || data.device_id || data.DEVICE_ID ||
            deviceInfo?.identifier || deviceInfo?.uuid || deviceInfo?.deviceId || deviceInfo?.device_id || '';

        const uploadDir = path.join(process.cwd(), 'uploads', 'face', String(empNo));
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

        const saveB64 = (b64: string, filePath: string) => {
            if (!b64) return;
            const raw = b64.split(';base64,').pop() || '';
            fs.writeFileSync(filePath, raw, { encoding: 'base64' });
        };

        saveB64(images.front, path.join(uploadDir, 'front.jpg'));
        saveB64(images.left, path.join(uploadDir, 'left.jpg'));
        saveB64(images.right, path.join(uploadDir, 'right.jpg'));

        const bioSql = await buildInsertSql(this.dataSource, 'MST_EMP_BIOMETRIC', {
            EMP_NO: empNo,
            FRONT_FACE_PATH: `uploads/face/${empNo}/front.jpg`,
            LEFT_FACE_PATH: `uploads/face/${empNo}/left.jpg`,
            RIGHT_FACE_PATH: `uploads/face/${empNo}/right.jpg`,
            FACE_VECTOR: JSON.stringify(data.faceVector || []),
            REGISTER_DATE: new Date(),
            STATUS: 1,
        });

        const devSql = await buildInsertSql(this.dataSource, 'MST_EMP_DEVICE', {
            EMP_NO: empNo,
            DEVICE_ID: registrationDeviceId,
            MODEL: deviceInfo?.model || '',
            OS_VERSION: deviceInfo?.osVersion || '',
            BIND_DATE: new Date(),
        });

        const safeEmp = escapeSql(empNo);
        return await executeQueryBatch(this.dataSource, [
            `DELETE FROM MST_EMP_BIOMETRIC WHERE EMP_NO = '${safeEmp}'`,
            bioSql,
            `DELETE FROM MST_EMP_DEVICE WHERE EMP_NO = '${safeEmp}'`,
            devSql,
        ]);
    }

    async getRegistrationDetails(empNo: string) {
        const safeEmp = escapeSql(empNo);
        return await this.dataSource.query(`
            SELECT b.*, d.DEVICE_ID
            FROM MST_EMP_BIOMETRIC b
            LEFT JOIN MST_EMP_DEVICE d ON b.EMP_NO = d.EMP_NO
            WHERE b.EMP_NO = '${safeEmp}' AND b.STATUS = 1
        `);
    }

    // ─── Notifications ─────────────────────────────────────────────────────────
    async saveFcmToken(body: any) {
        // Same FCM_DEVICE_TOKENS table as Payroll 1.0, so already-registered devices keep working
        return await this.fcm.saveToken(body, formatSysDateTime());
    }

    async sendPushNotification(body: any) {
        const empNo = (body?.EMP_NO || body?.TO || '').toString().trim();
        const title = body?.TITLE || body?.title || 'HRMS Notification';
        const message = body?.BODY || body?.MESSAGE || body?.body || '';
        const routeUrl = body?.ROUTE_URL || body?.route_url || body?.route || '';
        const notifType = body?.NOTIF_TYPE || body?.notif_type || 'NOTICE';
        const from = body?.FROM || body?.from || 'HRMS';
        const refTranNo = body?.REF_TRAN_NO || body?.TRAN_NO || '';
        const sysDateTime = formatSysDateTime();

        const recordInDb = body?.recordInDb !== false && body?.RECORD_IN_DB !== false;
        if (recordInDb && empNo) {
            try {
                await this.dataSource.query(buildNotificationInsertSql({
                    notifType,
                    from,
                    to: empNo.toUpperCase() === 'ALL' ? '' : empNo,
                    isBroadcast: empNo.toUpperCase() === 'ALL' ? 1 : 0,
                    refTranNo: String(refTranNo),
                    routeUrl,
                    title,
                    message,
                    sysDateTime,
                    sysLogin: from,
                }));
            } catch (e: any) {
            console.error('[LeaveApp Notification] failed:', e?.message || e);
        }
        }
        if (empNo) {
            const isAll = empNo.toUpperCase() === 'ALL';
            void this.fcm.pushForNotification({
                to: isAll ? '' : empNo,
                isBroadcast: isAll,
                title,
                message,
                notifType,
                refTranNo: String(refTranNo),
                routeUrl,
            });
        }
        return { success: true };
    }

    async markNotificationAsRead(body: any) {
        if (body?.ID) {
            await this.dataSource.query(`UPDATE NOTIFICATION SET STATUS_CODE = 1 WHERE ID = '${escapeSql(body.ID)}'`);
        } else if (body?.REF_TRAN_NO) {
            const typeCond = body?.NOTIF_TYPE ? `AND NOTIF_TYPE = '${escapeSql(body.NOTIF_TYPE)}'` : '';
            await this.dataSource.query(`UPDATE NOTIFICATION SET STATUS_CODE = 1 WHERE REF_TRAN_NO = '${escapeSql(body.REF_TRAN_NO)}' ${typeCond}`);
        }
        return { success: true };
    }

    /**
     * Creates today's birthday notifications (idempotent: safe to call on every app open).
     * Per birthday employee:
     *   - personal wish   : TO = EMP_NO,  REF_TRAN_NO = BDAY-<EMP_NO>-<YYYYMMDD>
     *   - team broadcast  : IS_BROADCAST, REF_TRAN_NO = BDAYALL-<EMP_NO>-<YYYYMMDD>
     * FROM = 'HRMS' (system), never a hardcoded employee.
     */
    async triggerBirthdays() {
        const list = await this.dataSource.query(`
            SELECT EMP_NO, NAME, BIRTH_DATE FROM MSTEMPLOYEE
            WHERE STATUS_CODE = 0 AND MONTH(BIRTH_DATE) = MONTH(GETDATE()) AND DAY(BIRTH_DATE) = DAY(GETDATE())
        `);

        const now = new Date();
        const pad = (n: number) => n.toString().padStart(2, '0');
        const ymd = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
        const sysDateTime = formatSysDateTime(now);
        let created = 0;

        const validEmps = (list || [])
            .map((emp: any) => ({
                empNo: String(emp.EMP_NO ?? '').trim(),
                name: String(emp.NAME ?? '').trim() || `Employee ${String(emp.EMP_NO ?? '').trim()}`,
            }))
            .filter((e: any) => Boolean(e.empNo));

        // 1. Personal birthday notification for each birthday employee
        for (const emp of validEmps) {
            const ref = `BDAY-${emp.empNo}-${ymd}`;
            const title = 'Happy Birthday!';
            const message = `Dear ${emp.name}, wishing you a very Happy Birthday! Have a wonderful day and a great year ahead!`;
            try {
                const insertSql = buildNotificationInsertSql({
                    notifType: 'BIRTHDAY',
                    from: 'HRMS',
                    to: emp.empNo,
                    isBroadcast: 0,
                    refTranNo: ref,
                    routeUrl: '/pages/birthday',
                    title,
                    message,
                    sysDateTime,
                    sysLogin: 'HRMS',
                });
                const res = await this.dataSource.query(`
                    IF NOT EXISTS (SELECT 1 FROM NOTIFICATION WHERE NOTIF_TYPE = 'BIRTHDAY' AND REF_TRAN_NO = '${escapeSql(ref)}')
                    BEGIN
                        ${insertSql}
                        SELECT 1 AS CREATED
                    END
                `);
                if (Array.isArray(res) && res.some((r: any) => r?.CREATED === 1)) {
                    created++;
                    void this.fcm.pushForNotification({
                        to: emp.empNo,
                        isBroadcast: 0,
                        excludeEmpNos: [],
                        title,
                        message,
                        notifType: 'BIRTHDAY',
                        refTranNo: ref,
                        routeUrl: '/pages/birthday',
                    });
                }
            } catch (e: any) {
                console.error(`[Birthday] Notification ${ref} failed:`, e?.message);
            }
        }

        // 2. Single broadcast notification for all employees:
        //    - 1 birthday  -> show employee name
        //    - 2+ birthdays -> show summary count and open birthday page
        if (validEmps.length > 0) {
            const isSingle = validEmps.length === 1;
            const ref = isSingle ? `BDAYALL-${validEmps[0].empNo}-${ymd}` : `BDAYALL-${ymd}`;
            const title = isSingle ? 'Birthday Today' : 'Birthdays Today';
            const message = isSingle
                ? `Today is ${validEmps[0].name}'s birthday. Send your wishes!`
                : `Today is ${validEmps.length} employees' birthday. Tap to see and send your wishes!`;
            const excludeEmpNos = isSingle ? [validEmps[0].empNo] : [];

            try {
                const insertSql = buildNotificationInsertSql({
                    notifType: 'BIRTHDAY',
                    from: 'HRMS',
                    to: '',
                    isBroadcast: 1,
                    refTranNo: ref,
                    routeUrl: '/pages/birthday',
                    title,
                    message,
                    sysDateTime,
                    sysLogin: 'HRMS',
                });
                const res = await this.dataSource.query(`
                    IF NOT EXISTS (SELECT 1 FROM NOTIFICATION WHERE NOTIF_TYPE = 'BIRTHDAY' AND REF_TRAN_NO = '${escapeSql(ref)}')
                    BEGIN
                        ${insertSql}
                        SELECT 1 AS CREATED
                    END
                `);
                if (Array.isArray(res) && res.some((r: any) => r?.CREATED === 1)) {
                    created++;
                    void this.fcm.pushForNotification({
                        to: '',
                        isBroadcast: 1,
                        excludeEmpNos,
                        title,
                        message,
                        notifType: 'BIRTHDAY',
                        refTranNo: ref,
                        routeUrl: '/pages/birthday',
                    });
                }
            } catch (e: any) {
                console.error(`[Birthday] Broadcast notification ${ref} failed:`, e?.message);
            }
        }

        // Close birthday notifications from earlier days so they don't stay forever
        try {
            await this.dataSource.query(`
                UPDATE NOTIFICATION SET STATUS_CODE = 1
                WHERE NOTIF_TYPE = 'BIRTHDAY' AND STATUS_CODE = 0 AND LEFT(SYSADD_DATETIME, 8) < '${ymd}'
            `);
        } catch (e: any) {
            console.error('[LeaveApp Notification] failed:', e?.message || e);
        }

        return { success: true, count: list?.length || 0, created, birthdays: list || [] };
    }

    // ─── Profile Photo ─────────────────────────────────────────────────────────
    async processProfilePhotos(files: Express.Multer.File[], vibhagName: string) {
        const uploadDir = path.join(process.cwd(), 'uploads');
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
        const saved: any[] = [];
        for (const f of files || []) {
            const ext = path.extname(f.originalname).toLowerCase() || '.jpg';
            const newName = `${vibhagName}${ext}`;
            const target = path.join(uploadDir, newName);
            if (f.path && f.path !== target) {
                fs.copyFileSync(f.path, target);
                try { fs.unlinkSync(f.path); } catch { }
            }
            saved.push({ filename: newName, path: `/uploads/${newName}` });
        }
        return saved;
    }

    getProfilePhotoBase64(empNo: string) {
        const uploadPath = path.join(process.cwd(), 'uploads', `${empNo}.jpg`);
        if (fs.existsSync(uploadPath)) {
            const b64 = fs.readFileSync(uploadPath, { encoding: 'base64' });
            return { exists: true, image: `data:image/jpeg;base64,${b64}` };
        }
        return { exists: false, image: null };
    }
}
