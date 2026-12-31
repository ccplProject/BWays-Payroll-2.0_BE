import { BadRequestException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import * as cron from 'node-cron';
import { FcmService } from '../../../libs/Fcm/fcm.service';
import { buildNotificationInsertSql, formatSysDateTime } from '../../MobileApp/mobile-app-db.helper';

@Injectable()
export class HrCircularService implements OnModuleInit, OnModuleDestroy {
  private cronTask: cron.ScheduledTask | null = null;
  private isProcessingCron = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly fcm: FcmService,
  ) {}

  onModuleInit() {
    // Check every minute for scheduled circulars whose publish time has arrived
    this.cronTask = cron.schedule('* * * * *', () => {
      void this.processScheduledCirculars();
    });
  }

  onModuleDestroy() {
    if (this.cronTask) {
      this.cronTask.stop();
      this.cronTask = null;
    }
  }

  private getUploadDir(): string {
    const dir = path.join(process.cwd(), 'uploads', 'circulars');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private async nextTranNo(): Promise<string> {
    const rows: any[] = await this.dataSource.query(
      `SELECT ISNULL(MAX(TRAN_NO), 0) + 1 AS NEXT_NO FROM TRNHRCIRCULAR`,
    );
    return String(rows?.[0]?.NEXT_NO || 1);
  }

  async save(body: any, file?: Express.Multer.File) {
    const title = String(body?.TITLE ?? '').trim();
    if (!title) throw new BadRequestException('Title is required.');

    const category = String(body?.CATEGORY || 'Circular').trim().slice(0, 50);
    const description = String(body?.DESCRIPTION ?? '').trim();
    const isActive = body?.IS_ACTIVE === false || body?.IS_ACTIVE === 0 || body?.IS_ACTIVE === '0' ? 0 : 1;
    const scheduleRaw = String(body?.SCHEDULE_AT ?? '').trim();
    const scheduleAt = scheduleRaw ? new Date(scheduleRaw) : null;
    if (scheduleAt && Number.isNaN(scheduleAt.getTime())) {
      throw new BadRequestException('Invalid schedule date/time.');
    }

    const sysLogin = String(body?.USER_LOGIN || 'ADMIN').trim().slice(0, 50);
    const sysDateTime = formatSysDateTime();
    const existingTranNo = String(body?.TRAN_NO ?? '').trim();
    const isEdit = /^\d+$/.test(existingTranNo) && Number(existingTranNo) > 0;
    const tranNo = isEdit ? existingTranNo : await this.nextTranNo();

    let fileName: string | null = null;
    let filePath: string | null = null;
    let mimeType: string | null = null;

    if (file) {
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      const targetName = `${tranNo}_${Date.now()}_${safeName}`;
      const absPath = path.join(this.getUploadDir(), targetName);
      fs.writeFileSync(absPath, file.buffer);
      fileName = file.originalname.slice(0, 255);
      filePath = path.join('uploads', 'circulars', targetName).replace(/\\/g, '/');
      mimeType = (file.mimetype || 'application/octet-stream').slice(0, 100);
    }

    const removeFile = String(body?.REMOVE_FILE || '') === '1';

    const repeatCount = scheduleAt ? Math.max(1, Number(body?.REPEAT_COUNT) || 1) : 1;
    const intervalMinutes = scheduleAt && repeatCount > 1 ? Math.max(0, Number(body?.INTERVAL_MINUTES) || 0) : 0;

    if (isEdit) {
      await this.dataSource.query(
        `UPDATE TRNHRCIRCULAR
         SET TITLE = @1,
             CATEGORY = @2,
             DESCRIPTION = @3,
             SCHEDULE_AT = @4,
             IS_ACTIVE = @5,
             SYSCHNG_LOGIN = @6,
             SYSCHNG_DATETIME = @7,
             REPEAT_COUNT = @8,
             INTERVAL_MINUTES = @9
             ${file ? ', FILE_NAME = @10, FILE_PATH = @11, MIME_TYPE = @12' : (removeFile ? ', FILE_NAME = NULL, FILE_PATH = NULL, MIME_TYPE = NULL' : '')}
         WHERE TRAN_NO = CONVERT(BIGINT, @0)`,
        file
          ? [tranNo, title, category, description, scheduleAt, isActive, sysLogin, sysDateTime, repeatCount, intervalMinutes, fileName, filePath, mimeType]
          : [tranNo, title, category, description, scheduleAt, isActive, sysLogin, sysDateTime, repeatCount, intervalMinutes],
      );
    } else {
      await this.dataSource.query(
        `INSERT INTO TRNHRCIRCULAR
          (TRAN_NO, TITLE, CATEGORY, DESCRIPTION, FILE_NAME, FILE_PATH, MIME_TYPE, SCHEDULE_AT, IS_SENT, IS_ACTIVE, STATUS_CODE, SYSADD_LOGIN, SYSADD_DATETIME, REPEAT_COUNT, INTERVAL_MINUTES, SENT_COUNT)
         VALUES
          (CONVERT(BIGINT, @0), @1, @2, @3, @4, @5, @6, @7, 0, @8, 0, @9, @10, @11, @12, 0)`,
        [tranNo, title, category, description, fileName, filePath, mimeType, scheduleAt, isActive, sysLogin, sysDateTime, repeatCount, intervalMinutes],
      );
    }

    // Send immediately if Active and (no schedule OR schedule time already passed)
    if (isActive === 1 && (!scheduleAt || scheduleAt.getTime() <= Date.now())) {
      await this.sendCircularNotification(tranNo, title, category, sysLogin);
    }

    return { success: true, TRAN_NO: tranNo };
  }

  async toggleStatus(body: { TRAN_NO: string | number; IS_ACTIVE: boolean | number; USER_LOGIN?: string }) {
    const tranNo = String(body?.TRAN_NO ?? '').trim();
    if (!/^\d+$/.test(tranNo)) throw new BadRequestException('Invalid TRAN_NO.');
    const isActive = body?.IS_ACTIVE === true || body?.IS_ACTIVE === 1 || String(body?.IS_ACTIVE) === '1' ? 1 : 0;
    const sysLogin = String(body?.USER_LOGIN || 'ADMIN').trim().slice(0, 50);

    await this.dataSource.query(
      `UPDATE TRNHRCIRCULAR
       SET IS_ACTIVE = @1, SYSCHNG_LOGIN = @2, SYSCHNG_DATETIME = @3
       WHERE TRAN_NO = CONVERT(BIGINT, @0)`,
      [tranNo, isActive, sysLogin, formatSysDateTime()],
    );
    return { success: true, TRAN_NO: tranNo, IS_ACTIVE: isActive };
  }

  async softDelete(body: { TRAN_NO: string | number; USER_LOGIN?: string }) {
    const tranNo = String(body?.TRAN_NO ?? '').trim();
    if (!/^\d+$/.test(tranNo)) throw new BadRequestException('Invalid TRAN_NO.');
    const sysLogin = String(body?.USER_LOGIN || 'ADMIN').trim().slice(0, 50);

    await this.dataSource.query(
      `UPDATE TRNHRCIRCULAR
       SET STATUS_CODE = 1, SYSCHNG_LOGIN = @1, SYSCHNG_DATETIME = @2
       WHERE TRAN_NO = CONVERT(BIGINT, @0)`,
      [tranNo, sysLogin, formatSysDateTime()],
    );
    return { success: true, TRAN_NO: tranNo };
  }

  async listForAdmin() {
    return await this.dataSource.query(
      `SELECT CONVERT(VARCHAR(30), TRAN_NO) AS TRAN_NO,
              TITLE, CATEGORY, DESCRIPTION, FILE_NAME, MIME_TYPE,
              SCHEDULE_AT, IS_SENT, IS_ACTIVE, STATUS_CODE,
              SYSADD_LOGIN, SYSADD_DATETIME
       FROM TRNHRCIRCULAR
       ORDER BY TRAN_NO DESC`,
    );
  }

  async listForMobile() {
    return await this.dataSource.query(
      `SELECT CONVERT(VARCHAR(30), TRAN_NO) AS TRAN_NO,
              TITLE, CATEGORY, DESCRIPTION, FILE_NAME, MIME_TYPE,
              COALESCE(CONVERT(VARCHAR(10), SCHEDULE_AT, 103), LEFT(SYSADD_DATETIME, 8)) AS PUBLISHED_DATE,
              SYSADD_DATETIME
       FROM TRNHRCIRCULAR
       WHERE STATUS_CODE = 0
         AND IS_ACTIVE = 1
         AND (SCHEDULE_AT IS NULL OR SCHEDULE_AT <= GETDATE())
       ORDER BY TRAN_NO DESC`,
    );
  }

  async getFile(tranNoRaw: string) {
    const tranNo = String(tranNoRaw ?? '').trim();
    if (!/^\d+$/.test(tranNo)) throw new BadRequestException('Invalid TRAN_NO.');
    const rows: any[] = await this.dataSource.query(
      `SELECT TOP 1 FILE_NAME, FILE_PATH, MIME_TYPE FROM TRNHRCIRCULAR WHERE TRAN_NO = CONVERT(BIGINT, @0) AND STATUS_CODE = 0`,
      [tranNo],
    );
    const row = rows?.[0];
    if (!row?.FILE_PATH) throw new NotFoundException('Attachment not found.');
    const absPath = path.isAbsolute(row.FILE_PATH) ? row.FILE_PATH : path.join(process.cwd(), row.FILE_PATH);
    if (!fs.existsSync(absPath)) throw new NotFoundException('Attachment file missing on server.');
    return { absPath, fileName: row.FILE_NAME || 'circular', mimeType: row.MIME_TYPE || 'application/octet-stream' };
  }

  private async processScheduledCirculars() {
    if (this.isProcessingCron) return;
    this.isProcessingCron = true;
    try {
      const due: any[] = await this.dataSource.query(
        `SELECT CONVERT(VARCHAR(30), TRAN_NO) AS TRAN_NO, TITLE, CATEGORY, SYSADD_LOGIN
         FROM TRNHRCIRCULAR
         WHERE STATUS_CODE = 0
           AND IS_ACTIVE = 1
           AND IS_SENT = 0
           AND SCHEDULE_AT IS NOT NULL
           AND SCHEDULE_AT <= GETDATE()
           AND (
             ISNULL(SENT_COUNT, 0) = 0
             OR (
               ISNULL(SENT_COUNT, 0) < ISNULL(REPEAT_COUNT, 1)
               AND LAST_SENT_AT IS NOT NULL
               AND DATEDIFF(MINUTE, LAST_SENT_AT, GETDATE()) >= ISNULL(INTERVAL_MINUTES, 0)
             )
           )`,
      );
      for (const item of due || []) {
        await this.sendCircularNotification(item.TRAN_NO, item.TITLE, item.CATEGORY, item.SYSADD_LOGIN || 'HR');
      }
    } catch (e: any) {
      console.error('[HrCircular Cron] failed:', e?.message || e);
    } finally {
      this.isProcessingCron = false;
    }
  }

  private async sendCircularNotification(tranNo: string, title: string, category: string, sysLogin: string) {
    try {
      const notif = {
        notifType: 'CIRCULAR',
        refTranNo: String(tranNo),
        routeUrl: '/pages/hr-circular',
        title: `New ${category || 'HR Circular'}`,
        message: `${title}`,
      };
      await this.dataSource.query(
        buildNotificationInsertSql({
          ...notif,
          from: sysLogin || 'HR',
          to: 'ALL',
          isBroadcast: 1,
          sysDateTime: formatSysDateTime(),
          sysLogin: (sysLogin || 'HR').slice(0, 10),
        }),
      );
      void this.fcm.pushBroadcast({
        title: notif.title,
        body: notif.message,
        data: { route: notif.routeUrl, NOTIF_TYPE: 'CIRCULAR', REF_TRAN_NO: String(tranNo) },
      });
      await this.dataSource.query(
        `UPDATE TRNHRCIRCULAR
         SET SENT_COUNT = ISNULL(SENT_COUNT, 0) + 1,
             LAST_SENT_AT = GETDATE(),
             IS_SENT = CASE
               WHEN ISNULL(SENT_COUNT, 0) + 1 >= ISNULL(REPEAT_COUNT, 1) THEN 1
               ELSE 0
             END
         WHERE TRAN_NO = CONVERT(BIGINT, @0)`,
        [tranNo],
      );
    } catch (e: any) {
      console.error(`[HrCircular] Notification for #${tranNo} failed:`, e?.message || e);
    }
  }
}
