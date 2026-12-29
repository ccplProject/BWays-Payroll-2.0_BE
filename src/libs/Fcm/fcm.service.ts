import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export interface PushMessage {
    title: string;
    body: string;
    /** Extra key/values for the app (all sent as strings). `route` is opened when the user taps the push. */
    data?: Record<string, any>;
}

/**
 * Firebase Cloud Messaging (HTTP v1) for the HRMS mobile app.
 *
 * - Device tokens live in FCM_DEVICE_TOKENS (same table/shape as Payroll 1.0, created if missing).
 * - Credentials: Firebase service-account JSON, looked up in this order:
 *     env FCM_SERVICE_ACCOUNT_PATH, <cwd>/firebase-adminsdk.json,
 *     <cwd>/serviceAccountKey.json, <cwd>/firebase-service-account.json
 *   Without it, pushes are skipped (in-app NOTIFICATION rows still work).
 * - Every send is best-effort: errors are logged, never thrown to the caller.
 */
@Injectable()
export class FcmService {
    private readonly logger = new Logger(FcmService.name);
    private serviceAccount: { project_id: string; client_email: string; private_key: string } | null = null;
    private accessToken: { value: string; expiresAt: number } | null = null;
    private readonly tablesReady = new WeakSet<object>();

    static readonly CHANNEL_ID = 'hrms_notifications';

    constructor(private readonly dataSource: DataSource) {
        this.loadServiceAccount();
    }

    get isConfigured(): boolean {
        return !!this.serviceAccount;
    }

    // ─── Config ────────────────────────────────────────────────────────────────
    private loadServiceAccount() {
        const candidates = [
            process.env.FCM_SERVICE_ACCOUNT_PATH,
            path.join(process.cwd(), 'firebase-adminsdk.json'),
            path.join(process.cwd(), 'serviceAccountKey.json'),
            path.join(process.cwd(), 'firebase-service-account.json'),
        ].filter(Boolean) as string[];

        for (const p of candidates) {
            if (!fs.existsSync(p)) continue;
            try {
                const json = JSON.parse(fs.readFileSync(p, 'utf8'));
                if (json?.project_id && json?.client_email && json?.private_key) {
                    this.serviceAccount = json;
                    this.logger.log(`Firebase service account loaded from ${p} (project: ${json.project_id})`);
                    return;
                }
                this.logger.warn(`Firebase file ${p} is missing project_id / client_email / private_key`);
            } catch (e: any) {
                this.logger.error(`Could not read Firebase service account ${p}: ${e?.message}`);
            }
        }
        this.logger.warn('No Firebase service account found: push notifications are disabled (in-app list still works).');
    }

    /** OAuth2 access token for FCM, signed with the service account key (RS256) and cached ~1h. */
    private async getAccessToken(): Promise<string | null> {
        if (!this.serviceAccount) return null;
        if (this.accessToken && this.accessToken.expiresAt > Date.now() + 60_000) {
            return this.accessToken.value;
        }

        const b64url = (input: Buffer | string) =>
            Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
        const now = Math.floor(Date.now() / 1000);
        const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
        const claims = b64url(
            JSON.stringify({
                iss: this.serviceAccount.client_email,
                scope: 'https://www.googleapis.com/auth/firebase.messaging',
                aud: 'https://oauth2.googleapis.com/token',
                iat: now,
                exp: now + 3600,
            }),
        );
        const signature = b64url(
            crypto.createSign('RSA-SHA256').update(`${header}.${claims}`).sign(this.serviceAccount.private_key),
        );

        try {
            const res = await fetch('https://oauth2.googleapis.com/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                    assertion: `${header}.${claims}.${signature}`,
                }).toString(),
            });
            const json: any = await res.json();
            if (!res.ok || !json?.access_token) {
                this.logger.error(`Google OAuth token error: ${JSON.stringify(json)}`);
                return null;
            }
            this.accessToken = { value: json.access_token, expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000 };
            return this.accessToken.value;
        } catch (e: any) {
            this.logger.error(`Google OAuth token request failed: ${e?.message}`);
            return null;
        }
    }

    // ─── Token table ───────────────────────────────────────────────────────────
    private async ensureTable() {
        // The DataSource is a per-company proxy, so remember per underlying connection.
        const key = (this.dataSource as any)?.driver || this.dataSource;
        if (this.tablesReady.has(key)) return;
        await this.dataSource.query(`
            IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'FCM_DEVICE_TOKENS')
            BEGIN
                CREATE TABLE FCM_DEVICE_TOKENS (
                    ID INT IDENTITY(1,1) PRIMARY KEY,
                    EMP_NO VARCHAR(50) NOT NULL,
                    FCM_TOKEN VARCHAR(500) NOT NULL,
                    DEVICE_TYPE VARCHAR(50) DEFAULT 'android',
                    DEVICE_ID VARCHAR(200) NULL,
                    SYSADD_DATETIME VARCHAR(50) NULL,
                    STATUS_CODE INT DEFAULT 0
                );
                CREATE INDEX IX_FCM_EMP ON FCM_DEVICE_TOKENS(EMP_NO);
            END
        `);
        this.tablesReady.add(key);
    }

    /** Save / refresh a device token for an employee (one active row per token). */
    async saveToken(payload: { EMP_NO?: any; FCM_TOKEN?: any; DEVICE_TYPE?: any; DEVICE_ID?: any }, sysDateTime: string) {
        const empNo = String(payload?.EMP_NO ?? '').trim();
        const token = String(payload?.FCM_TOKEN ?? '').trim();
        const deviceType = String(payload?.DEVICE_TYPE || 'android').trim().substring(0, 50);
        const deviceId = String(payload?.DEVICE_ID ?? '').trim().substring(0, 200);
        if (!empNo || !token) {
            return { success: false, STATUS_CODE_: 1, MESSAGE: 'EMP_NO and FCM_TOKEN are required.' };
        }

        try {
            await this.ensureTable();
            // A token belongs to one device: if another employee logs in on it, move it to them.
            await this.dataSource.query(
                `UPDATE FCM_DEVICE_TOKENS SET STATUS_CODE = 1 WHERE FCM_TOKEN = @0 AND EMP_NO <> @1 AND STATUS_CODE = 0`,
                [token, empNo],
            );
            const existing = await this.dataSource.query(
                `SELECT TOP 1 ID FROM FCM_DEVICE_TOKENS WHERE EMP_NO = @0 AND FCM_TOKEN = @1`,
                [empNo, token],
            );
            if (existing?.length) {
                await this.dataSource.query(
                    `UPDATE FCM_DEVICE_TOKENS SET STATUS_CODE = 0, SYSADD_DATETIME = @0, DEVICE_TYPE = @1, DEVICE_ID = @2 WHERE ID = @3`,
                    [sysDateTime, deviceType, deviceId, existing[0].ID],
                );
            } else {
                await this.dataSource.query(
                    `INSERT INTO FCM_DEVICE_TOKENS (EMP_NO, FCM_TOKEN, DEVICE_TYPE, DEVICE_ID, SYSADD_DATETIME, STATUS_CODE)
                     VALUES (@0, @1, @2, @3, @4, 0)`,
                    [empNo, token, deviceType, deviceId, sysDateTime],
                );
            }
            return { success: true, STATUS_CODE_: 0, MESSAGE: 'Token saved successfully.' };
        } catch (e: any) {
            this.logger.error(`Saving FCM token for ${empNo} failed: ${e?.message}`);
            return { success: false, STATUS_CODE_: 1, MESSAGE: 'Failed to save token.' };
        }
    }

    // ─── Sending ───────────────────────────────────────────────────────────────
    /** Push to every active device of the given employees. */
    async pushToEmployees(empNos: Array<string | number>, msg: PushMessage) {
        const list = [...new Set((empNos || []).map(e => String(e ?? '').trim()).filter(Boolean))];
        if (!list.length || !this.isConfigured) return { sent: 0 };
        try {
            await this.ensureTable();
            const placeholders = list.map((_, i) => `@${i}`).join(',');
            const rows = await this.dataSource.query(
                `SELECT DISTINCT FCM_TOKEN FROM FCM_DEVICE_TOKENS WHERE STATUS_CODE = 0 AND EMP_NO IN (${placeholders})`,
                list,
            );
            return await this.sendToTokens((rows || []).map((r: any) => r.FCM_TOKEN), msg);
        } catch (e: any) {
            this.logger.error(`Push to employees failed: ${e?.message}`);
            return { sent: 0 };
        }
    }

    /** Push to every active device, optionally skipping some employees. */
    async pushBroadcast(msg: PushMessage, excludeEmpNos: Array<string | number> = []) {
        if (!this.isConfigured) return { sent: 0 };
        try {
            await this.ensureTable();
            const exclude = [...new Set(excludeEmpNos.map(e => String(e ?? '').trim()).filter(Boolean))];
            const notIn = exclude.length ? `AND EMP_NO NOT IN (${exclude.map((_, i) => `@${i}`).join(',')})` : '';
            const rows = await this.dataSource.query(
                `SELECT DISTINCT FCM_TOKEN FROM FCM_DEVICE_TOKENS WHERE STATUS_CODE = 0 ${notIn}`,
                exclude,
            );
            return await this.sendToTokens((rows || []).map((r: any) => r.FCM_TOKEN), msg);
        } catch (e: any) {
            this.logger.error(`Broadcast push failed: ${e?.message}`);
            return { sent: 0 };
        }
    }

    /** Same NOTIFICATION semantics: broadcast when isBroadcast, else the single `to` employee. */
    async pushForNotification(n: { to?: string; isBroadcast?: number | boolean; title: string; message: string; notifType?: string; refTranNo?: string; routeUrl?: string; excludeEmpNos?: string[] }) {
        const msg: PushMessage = {
            title: n.title,
            body: n.message,
            data: { route: n.routeUrl || '/pages/notification', NOTIF_TYPE: n.notifType || '', REF_TRAN_NO: n.refTranNo || '' },
        };
        if (n.isBroadcast) return this.pushBroadcast(msg, n.excludeEmpNos || []);
        if (n.to) return this.pushToEmployees([n.to], msg);
        return { sent: 0 };
    }

    private async sendToTokens(tokens: string[], msg: PushMessage) {
        const unique = [...new Set(tokens.filter(Boolean))];
        if (!unique.length) return { sent: 0 };
        const accessToken = await this.getAccessToken();
        if (!accessToken || !this.serviceAccount) return { sent: 0 };

        const url = `https://fcm.googleapis.com/v1/projects/${this.serviceAccount.project_id}/messages:send`;
        const data: Record<string, string> = {};
        for (const [k, v] of Object.entries(msg.data || {})) data[k] = String(v ?? '');

        let sent = 0;
        const dead: string[] = [];
        // Small batches so a big broadcast does not open hundreds of sockets at once
        for (let i = 0; i < unique.length; i += 20) {
            const batch = unique.slice(i, i + 20);
            await Promise.all(
                batch.map(async token => {
                    try {
                        const res = await fetch(url, {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                message: {
                                    token,
                                    notification: { title: msg.title, body: msg.body },
                                    data,
                                    android: {
                                        priority: 'high',
                                        notification: { channel_id: FcmService.CHANNEL_ID, sound: 'default', default_vibrate_timings: true },
                                    },
                                },
                            }),
                        });
                        if (res.ok) {
                            sent++;
                            return;
                        }
                        const err: any = await res.json().catch(() => ({}));
                        const code = JSON.stringify(err?.error?.details || '') + (err?.error?.status || '') + (err?.error?.message || '');
                        if (/UNREGISTERED|NOT_FOUND|registration token is not a valid/i.test(code)) {
                            dead.push(token);
                        } else {
                            this.logger.error(`FCM send error (${res.status}): ${err?.error?.message || res.statusText}`);
                        }
                    } catch (e: any) {
                        this.logger.error(`FCM send failed: ${e?.message}`);
                    }
                }),
            );
        }

        if (dead.length) {
            try {
                await this.dataSource.query(
                    `UPDATE FCM_DEVICE_TOKENS SET STATUS_CODE = 1 WHERE FCM_TOKEN IN (${dead.map((_, i) => `@${i}`).join(',')})`,
                    dead,
                );
            } catch { }
        }
        return { sent, invalid: dead.length };
    }
}
