import * as crypto from 'crypto';
import { DataSource } from 'typeorm';

const VECTOR = Buffer.from([240, 3, 45, 29, 0, 76, 173, 59]);
const CRYPTO_KEY = 'A quick brown fox jumped over lazy dog.';

export function encrypt3DES(inputText: string): string {
    const md5Key = crypto.createHash('md5').update(CRYPTO_KEY).digest();
    const tripleDesKey = Buffer.concat([md5Key, md5Key.slice(0, 8)]);
    const cipher = crypto.createCipheriv('des-ede3-cbc', tripleDesKey, VECTOR);
    let encrypted = cipher.update(inputText, 'utf8', 'base64');
    encrypted += cipher.final('base64');
    return encrypted;
}

export function escapeSql(val: any): string {
    if (val === null || val === undefined) return '';
    return String(val).replace(/'/g, "''");
}

export function formatSysDateTime(date: Date = new Date()): string {
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function cleanSpValue(val: any): any {
    if (typeof val !== 'string') return val;
    const trimmed = val.trim();
    if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
        return trimmed.slice(1, -1);
    }
    return val;
}

/**
 * Execute an MSSQL stored procedure with positional parameters using the active TypeORM DataSource pool.
 */
export async function executeSpWithPositionalParams(
    ds: DataSource,
    spName: string,
    params: any[] = [],
    multiflag: boolean = false,
): Promise<any> {
    const cleanName = (spName || '').trim();
    if (!cleanName) return multiflag ? [[]] : [];

    const driver = ds.driver as any;
    const pool = driver?.master;
    if (!pool) {
        const paramStr = Array.isArray(params) ? params.join(', ') : '';
        const rows = await ds.query(paramStr ? `EXEC ${cleanName} ${paramStr}` : `EXEC ${cleanName}`);
        return multiflag ? [rows] : rows;
    }

    const spMeta: any[] = await ds.query(
        `SELECT PARAMETER_NAME, ORDINAL_POSITION FROM INFORMATION_SCHEMA.PARAMETERS WHERE SPECIFIC_NAME = @0 ORDER BY ORDINAL_POSITION`,
        [cleanName],
    );

    const request = pool.request();
    if (Array.isArray(params) && params.length > 0) {
        if (spMeta && spMeta.length > 0) {
            params.forEach((rawVal, idx) => {
                if (spMeta[idx]?.PARAMETER_NAME) {
                    const paramName = spMeta[idx].PARAMETER_NAME.replace(/^@/, '');
                    request.input(paramName, cleanSpValue(rawVal));
                }
            });
        } else {
            // Fallback raw EXEC if parameter metadata is unavailable
            const paramStr = params.join(', ');
            const rows = await ds.query(`EXEC ${cleanName} ${paramStr}`);
            return multiflag ? [rows] : rows;
        }
    }

    const result = await request.execute(cleanName);
    if (multiflag) return result.recordsets || [[]];
    return result.recordset || result.recordsets?.[0] || [];
}

/**
 * Execute multiple SQL statements in sequence on the given DataSource.
 */
export async function executeQueryBatch(ds: DataSource, queries: string[]): Promise<any> {
    const cleanQueries = (queries || []).filter(q => q && q.trim());
    let lastResult: any = [];
    for (const q of cleanQueries) {
        lastResult = await ds.query(q);
    }
    return lastResult;
}

/**
 * Build an INSERT SQL statement from a record object using `INFORMATION_SCHEMA.COLUMNS`.
 */
export async function buildInsertSql(ds: DataSource, tableName: string, data: Record<string, any>): Promise<string> {
    const cols: any[] = await ds.query(
        `SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = @0`,
        [tableName],
    );
    const colMap = new Map<string, string>();
    for (const c of cols || []) {
        colMap.set(String(c.COLUMN_NAME).toUpperCase(), String(c.DATA_TYPE).toLowerCase());
    }

    const fields: string[] = [];
    const values: string[] = [];

    for (const key of Object.keys(data || {})) {
        const raw = data[key];
        if (raw === '' || raw === null || raw === undefined || typeof raw === 'object') {
            if (!(raw instanceof Date)) continue;
        }
        const dtype = colMap.get(key.toUpperCase());
        if (!dtype) continue;

        fields.push(`[${key}]`);
        if (raw instanceof Date) {
            values.push(`'${raw.toISOString().slice(0, 19).replace('T', ' ')}'`);
        } else if (['varchar', 'nvarchar', 'char', 'nchar', 'text', 'ntext', 'date', 'datetime', 'smalldatetime'].includes(dtype)) {
            values.push(`N'${escapeSql(raw)}'`);
        } else if (dtype === 'bit') {
            values.push(raw === true || raw === 1 || raw === '1' ? '1' : '0');
        } else if (typeof raw === 'bigint') {
            values.push(raw.toString());
        } else if (typeof raw === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(raw)) {
            // Keep numeric strings as-is: Number() would round 18-digit bigint keys
            // (e.g. TRAN_NO 102627107110000021 -> ...020) and cause duplicate-key errors.
            values.push(raw.trim());
        } else {
            const num = Number(raw);
            values.push(Number.isNaN(num) ? `N'${escapeSql(raw)}'` : String(num));
        }
    }

    if (fields.length === 0) return '';
    return `INSERT INTO [${tableName}] (${fields.join(', ')}) VALUES (${values.join(', ')})`;
}

/**
 * Build an idempotent `NOTIFICATION` insert statement supporting both IDENTITY and non-IDENTITY `ID` columns.
 */
export function buildNotificationInsertSql(params: {
    notifType: string;
    from: string;
    to: string;
    isBroadcast?: number;
    refTranNo?: string;
    routeUrl?: string;
    title: string;
    message: string;
    sysDateTime: string;
    sysLogin: string;
}): string {
    const t = escapeSql(params.notifType);
    const f = escapeSql(params.from);
    const to = escapeSql(params.to);
    const bc = params.isBroadcast ? 1 : 0;
    const ref = escapeSql(params.refTranNo || '');
    const route = escapeSql(params.routeUrl || '');
    const title = escapeSql(params.title);
    const msg = escapeSql(params.message);
    const dt = escapeSql(params.sysDateTime);
    const login = escapeSql(params.sysLogin);

    return `
      IF COLUMNPROPERTY(OBJECT_ID('NOTIFICATION'), 'ID', 'IsIdentity') = 1
      BEGIN
        INSERT INTO NOTIFICATION ([NOTIF_TYPE], [FROM], [TO], [IS_BROADCAST], [REF_TRAN_NO], [ROUTE_URL], [STATUS_CODE], [TITLE], [MESSAGE], [SYSADD_DATETIME], [SYSADD_LOGIN])
        VALUES ('${t}', '${f}', '${to}', ${bc}, '${ref}', '${route}', 0, N'${title}', N'${msg}', '${dt}', '${login}');
      END
      ELSE
      BEGIN
        INSERT INTO NOTIFICATION ([ID], [NOTIF_TYPE], [FROM], [TO], [IS_BROADCAST], [REF_TRAN_NO], [ROUTE_URL], [STATUS_CODE], [TITLE], [MESSAGE], [SYSADD_DATETIME], [SYSADD_LOGIN])
        VALUES ((SELECT ISNULL(MAX(CAST(ID AS BIGINT)), 0) + 1 FROM NOTIFICATION), '${t}', '${f}', '${to}', ${bc}, '${ref}', '${route}', 0, N'${title}', N'${msg}', '${dt}', '${login}');
      END
    `;
}

