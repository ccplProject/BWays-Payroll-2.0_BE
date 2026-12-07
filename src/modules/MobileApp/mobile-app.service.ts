import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { getUserDataSource } from '../../database/connection_manager';

@Injectable()
export class MobileAppService {

    /**
     * Validate Company Code in `KEY-COMPANYID` format against `site.config.js`
     * and verify the company ID in the tenant's `CNFCOMPANYLIST` table.
     */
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
            return {
                STATUS_CODE_: 1,
                MESSAGE: 'No configuration found in site.config.js. Please contact your administrator.'
            };
        }

        let uniqueKey: string | null = null;
        let targetCompanyId: string | null = null;

        // Match longest key first with '-' delimiter (e.g. DEFAULT-101)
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
            if (exactKey) {
                return {
                    STATUS_CODE_: 1,
                    MESSAGE: 'Please enter company code with ID.'
                };
            }
            return {
                STATUS_CODE_: 1,
                MESSAGE: 'This company code does not exist. If you believe this is incorrect, contact your administrator.'
            };
        }

        if (!targetCompanyId) {
            return {
                STATUS_CODE_: 1,
                MESSAGE: 'Please enter company code with ID.'
            };
        }

        try {
            let companies = await this.fetchCompanies(uniqueKey);
            if (!companies || companies.length === 0) {
                companies = [{ id: '1', name: uniqueKey, shortName: uniqueKey }];
            }

            const matched = companies.find((c: any) =>
                String(c.id).trim().toUpperCase() === targetCompanyId!.toUpperCase() ||
                String(c.name || '').trim().toUpperCase() === targetCompanyId!.toUpperCase() ||
                String(c.shortName || '').trim().toUpperCase() === targetCompanyId!.toUpperCase()
            );

            if (!matched) {
                return {
                    STATUS_CODE_: 1,
                    MESSAGE: `Company ID '${targetCompanyId}' not found for '${uniqueKey}'.`
                };
            }

            return {
                STATUS_CODE_: 0,
                companyUnique: uniqueKey,
                selectedCompanyId: String(matched.id),
                selectedCompany: matched,
                companies
            };
        } catch (error) {
            console.error('[MobileApp] Error fetching companies for uniqueKey:', error);
            return {
                STATUS_CODE_: 0,
                companyUnique: uniqueKey,
                selectedCompanyId: targetCompanyId,
                selectedCompany: { id: targetCompanyId, name: targetCompanyId, shortName: targetCompanyId },
                companies: [{ id: targetCompanyId, name: targetCompanyId, shortName: targetCompanyId }]
            };
        }
    }

    /**
     * Fetch active companies from `CNFCOMPANY` for a given tenant key.
     */
    private async fetchCompanies(uniqueKey: string): Promise<any[]> {
        const userDs = await getUserDataSource(uniqueKey);
        return await userDs.query(
            `SELECT COMPANY_ID as id, NAME as name, SHORT_NAME as shortName FROM CNFCOMPANY WHERE STATUS_CODE = 0`
        );
    }

    /**
     * Fetch company list for a given tenant key.
     */
    async getCompanies(data: any) {
        const uniqueKey = data?.companyUnique || 'DEFAULT';
        try {
            let companies = await this.fetchCompanies(uniqueKey);
            if (!companies || companies.length === 0) {
                companies = [{ id: '1', name: uniqueKey, shortName: uniqueKey }];
            }
            return { STATUS_CODE_: 0, companies };
        } catch (error) {
            console.error('[MobileApp] Error in getCompanies:', error);
            return { STATUS_CODE_: 1, MESSAGE: 'Unable to load companies.', companies: [] };
        }
    }
}

