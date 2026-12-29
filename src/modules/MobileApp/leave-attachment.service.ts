import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { getCompanyId, getCompanyUnique } from '../../database/context';

export const LEAVE_ATTACH_MAX_BYTES = 5 * 1024 * 1024;
export const LEAVE_ATTACH_REPORT_CODE = 250001;

const ALLOWED: Record<string, { ext: string; magic: number[] }> = {
    'image/jpeg': { ext: '.jpg', magic: [0xff, 0xd8, 0xff] },
    'image/png': { ext: '.png', magic: [0x89, 0x50, 0x4e, 0x47] },
    'application/pdf': { ext: '.pdf', magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
};

export function isAllowedLeaveAttachMime(mime: string): boolean {
    return !!ALLOWED[String(mime || '').toLowerCase()];
}

/** Keeps a path segment to safe characters so header values cannot escape the uploads folder. */
function safeSegment(value: unknown, fallback: string): string {
    const s = String(value ?? '').replace(/[^A-Za-z0-9_-]/g, '');
    return s || fallback;
}

/**
 * Leave application attachment (single file per leave).
 * Files live at uploads/<company-unique>/<company-id>/<TRAN_NO>_<unique-id>.<ext>;
 * TRNEMPLEAVEATTACH keeps the original name shown in the app.
 */
@Injectable()
export class LeaveAttachmentService {
    private readonly tablesReady = new WeakSet<object>();

    constructor(private readonly dataSource: DataSource) { }

    async ensureTable() {
        const key = (this.dataSource as any)?.driver || this.dataSource;
        if (this.tablesReady.has(key)) return;
        await this.dataSource.query(`
            IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'TRNEMPLEAVEATTACH')
            BEGIN
                CREATE TABLE TRNEMPLEAVEATTACH (
                    ID INT IDENTITY(1,1) PRIMARY KEY,
                    TRAN_NO VARCHAR(50) NOT NULL,
                    SR_NO INT NOT NULL DEFAULT 1,
                    FILE_NAME VARCHAR(200) NOT NULL,
                    ORIGINAL_NAME NVARCHAR(255) NOT NULL,
                    MIME_TYPE VARCHAR(100) NOT NULL,
                    FILE_SIZE INT NOT NULL,
                    FILE_PATH VARCHAR(500) NOT NULL,
                    SYSADD_DATETIME VARCHAR(50) NULL,
                    SYSADD_LOGIN VARCHAR(50) NULL,
                    STATUS_CODE INT NOT NULL DEFAULT 0
                );
                CREATE INDEX IX_TRNEMPLEAVEATTACH_TRAN ON TRNEMPLEAVEATTACH(TRAN_NO);
            END
        `);
        this.tablesReady.add(key);
    }

    /** Leave types that need an attachment (CNFREPORTD, REPORT_CODE 250001). */
    async getRequiredLeaveTypes(): Promise<{ leaveCodes: number[]; leaves: any[] }> {
        const rows: any[] = await this.dataSource.query(
            `SELECT D.AC_CODE AS LEAVE_TYPE, ISNULL(L.NAME, '') AS LEAVE_NAME
               FROM CNFREPORTD D
               LEFT JOIN MSTPAYLEAVES L ON L.CODE = D.AC_CODE
              WHERE D.REPORT_CODE = @0 AND D.STATUS_CODE = 0`,
            [LEAVE_ATTACH_REPORT_CODE],
        );
        return {
            leaveCodes: rows.map((r) => Number(r.LEAVE_TYPE)).filter((n) => !Number.isNaN(n)),
            leaves: rows,
        };
    }

    async isAttachmentRequired(leaveType: unknown): Promise<boolean> {
        const code = Number(leaveType);
        if (Number.isNaN(code)) return false;
        const { leaveCodes } = await this.getRequiredLeaveTypes();
        return leaveCodes.includes(code);
    }

    /** Checks type, size and the file's first bytes; throws a 400 with a readable message. */
    validate(file: Express.Multer.File) {
        const mime = String(file?.mimetype || '').toLowerCase();
        const rule = ALLOWED[mime];
        if (!rule) throw new BadRequestException('Only JPG, PNG or PDF files are allowed.');
        if (!file.buffer?.length) throw new BadRequestException('The attached file is empty.');
        if (file.size > LEAVE_ATTACH_MAX_BYTES) throw new BadRequestException('The attachment must be 5 MB or smaller.');
        const head = file.buffer.subarray(0, rule.magic.length);
        if (!rule.magic.every((b, i) => head[i] === b)) {
            throw new BadRequestException('The file content does not match its type.');
        }
    }

    async getMeta(tranNo: string | number) {
        await this.ensureTable();
        const rows: any[] = await this.dataSource.query(
            `SELECT TOP 1 TRAN_NO, SR_NO, ORIGINAL_NAME, MIME_TYPE, FILE_SIZE, SYSADD_DATETIME
               FROM TRNEMPLEAVEATTACH
              WHERE TRAN_NO = @0 AND STATUS_CODE = 0
              ORDER BY SR_NO DESC, ID DESC`,
            [String(tranNo)],
        );
        return rows?.[0] || null;
    }

    async hasAttachment(tranNo: string | number): Promise<boolean> {
        return !!(await this.getMeta(tranNo));
    }

    /**
     * Writes the file to disk and returns the SQL that records it, so the caller can run it
     * in the same batch as the leave rows. Call removeWritten() if that batch fails.
     */
    async prepare(tranNo: string | number, file: Express.Multer.File, sysDateTime: string, sysLogin: string) {
        this.validate(file);
        await this.ensureTable();

        const cu = safeSegment(getCompanyUnique(), 'default');
        const cid = safeSegment(getCompanyId(), '0');
        const tran = safeSegment(tranNo, '');
        if (!tran) throw new BadRequestException('Invalid transaction number for the attachment.');

        const relDir = path.posix.join('uploads', cu, cid);
        const absDir = path.join(process.cwd(), relDir);
        fs.mkdirSync(absDir, { recursive: true });

        const mime = file.mimetype.toLowerCase();
        const storedName = `${tran}_${randomBytes(8).toString('hex')}${ALLOWED[mime].ext}`;
        const absPath = path.join(absDir, storedName);
        await fs.promises.writeFile(absPath, file.buffer);

        const originalName = path.basename(String(file.originalname || `attachment${ALLOWED[mime].ext}`)).slice(0, 255);
        const q = (v: string) => v.replace(/'/g, "''");
        const sql = [
            // Single file per leave: retire the previous one (kept on disk for audit).
            `UPDATE TRNEMPLEAVEATTACH SET STATUS_CODE = 1 WHERE TRAN_NO = '${q(String(tranNo))}' AND STATUS_CODE = 0`,
            `INSERT INTO TRNEMPLEAVEATTACH (TRAN_NO, SR_NO, FILE_NAME, ORIGINAL_NAME, MIME_TYPE, FILE_SIZE, FILE_PATH, SYSADD_DATETIME, SYSADD_LOGIN, STATUS_CODE)
             VALUES ('${q(String(tranNo))}',
                     (SELECT ISNULL(MAX(SR_NO), 0) + 1 FROM TRNEMPLEAVEATTACH WHERE TRAN_NO = '${q(String(tranNo))}'),
                     '${q(storedName)}', N'${q(originalName)}', '${q(mime)}', ${Number(file.size)},
                     '${q(path.posix.join(relDir, storedName))}', '${q(sysDateTime)}', '${q(sysLogin)}', 0)`,
        ];
        return { sql, absPath };
    }

    removeWritten(absPath?: string) {
        if (!absPath) return;
        fs.promises.unlink(absPath).catch(() => undefined);
    }

    /** Resolves the stored file for streaming; refuses anything outside the uploads folder. */
    async getFile(tranNo: string | number) {
        await this.ensureTable();
        const rows: any[] = await this.dataSource.query(
            `SELECT TOP 1 ORIGINAL_NAME, MIME_TYPE, FILE_PATH
               FROM TRNEMPLEAVEATTACH
              WHERE TRAN_NO = @0 AND STATUS_CODE = 0
              ORDER BY SR_NO DESC, ID DESC`,
            [String(tranNo)],
        );
        const row = rows?.[0];
        if (!row) throw new NotFoundException('No attachment for this leave.');

        const root = path.resolve(process.cwd(), 'uploads');
        const abs = path.resolve(process.cwd(), String(row.FILE_PATH));
        if (!abs.startsWith(root + path.sep) || !fs.existsSync(abs)) {
            throw new NotFoundException('Attachment file not found.');
        }
        return { abs, originalName: String(row.ORIGINAL_NAME || 'attachment'), mime: String(row.MIME_TYPE) };
    }
}
