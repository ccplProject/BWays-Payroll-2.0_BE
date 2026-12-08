import { Injectable } from '@nestjs/common';
import { spawn } from 'child_process';
import * as path from 'path';
import { __MSSQL_DB_USER, __MSSQL_DB_PASSWORD, __MSSQL_DB_SERVER, __MSSQL_DATABASE_MAIN, __CREXPORT, __MSSQL_DB_PORT, __MSSQL_DATABASE_USER, __MSSQL_DB_USPASSWORD, __MSSQL_DB_USPORT, __MSSQL_DB_USSERVER, __MSSQL_DB_USUSER } from 'src/config/config.config';
import * as cron from 'node-cron';
import * as fs from 'fs';
import * as moment from 'moment';
import { getCompanyUnique } from 'src/database/context';
import { __FE_URL, __OTP_GET_URL, __OTP_SEND, __WHATSAPP_CONFIG } from 'src/config/config.config';
import { getPool, getUserPool } from 'src/database/connection_manager';
// import { MsgSenderService } from 'src/msg-sender/msg-sender.service';

/*  exportType : mentioned in FE (print page): 
enum ReportExportType {
  RTF = "RTF",
  TXT = "TXT",
  TAB = "TAB",
  CSV = "CSV",
  PDF = "PDF",
  RPT = "RPT",
  DOC = "DOC",
  XLS = "XLS",
  XLSDATA = "XLSDATA",
  ERTF = "ERTF",
  XML = "XML",
  HTM = "HTM",
}
  */

@Injectable()
export class ReportService {
  constructor(
    // private msgSenderService: MsgSenderService,
  ) {
  }
  reportAssetsPath: string = '';
  async createReport(data: any): Promise<any> {
    let parameterString: string = "";
    let formulaString: string = "";
    if (data.parameters.length != 0) {
      for (let item of data.parameters) {
        parameterString += `-a "${item}" `;
      }
    }
    if (data.formulas.length != 0) {
      for (let item of data.formulas) {
        formulaString += ` -b "${item}"`
      }
    }


    const params = {
      fileName: data.fileName,
      parameters: parameterString,
      formulas: formulaString,
      session_id: data.session_id,
      exportType: data.exportType ?? "pdf", ///-------- default to `pdf`
      isUserDB: data.isUserDB ?? false /////*-------------- if true then rpt run on userdatabse instead of company database  --------------*/
    };

    try {
      let data = await this.processRequest(params)
      console.log(data);           // Log or use the received data
      return data;
    } catch (error) {
      console.log(error)
      // Handle error as needed
      throw new Error('Failed to fetch the report');
    }
  }

  //------------ Create Pdf
  async processRequest(data: any): Promise<any> {
    this.reportAssetsPath = path.resolve(__dirname, '../assets/report/');

    // Use the dynamic DB connection used by the rest of the app (per-company)
    const pool = await getPool();
    const poolConfig = pool.config as any;
    const dbServer = poolConfig.server ?? __MSSQL_DB_SERVER;
    const dbPort = poolConfig.port ?? __MSSQL_DB_PORT;
    const dbUser = poolConfig.user ?? __MSSQL_DB_USER;
    const dbPassword = poolConfig.password ?? __MSSQL_DB_PASSWORD;
    const dbDatabase = poolConfig.database ?? __MSSQL_DATABASE_MAIN;

    const userPool = await getUserPool(getCompanyUnique());
    const userPoolConfig = userPool.config as any;
    const userDbServer = userPoolConfig.server ?? __MSSQL_DB_USSERVER;
    const userDbPort = userPoolConfig.port ?? __MSSQL_DB_USPORT;
    const userDbUser = userPoolConfig.user ?? __MSSQL_DB_USUSER;
    const userDbPassword = userPoolConfig.password ?? __MSSQL_DB_USPASSWORD;
    const userDbDatabase = userPoolConfig.database ?? __MSSQL_DATABASE_USER;

    const dbPasswordVal = data?.isUserDB ? userDbPassword : dbPassword;
    const passwordArg = dbPasswordVal ? `-P "${dbPasswordVal}" ` : '';

    const serverArgVal = this.formatServerParam(
      data?.isUserDB ? userDbServer : dbServer,
      data?.isUserDB ? userDbPort : dbPort,
    );

    const sessionCodeRaw = `${data?.session_id ?? moment().format("YYYYMMDDHHmmss")}`.replace(/-/g, '');
    const cleanSessionCode = sessionCodeRaw.replace(/[^\w-]/g, '');
    const cleanExportType = `${data.exportType ?? "pdf"}`.replace(/[^\w-]/g, '');
    const outputDocx = `${cleanSessionCode}__${moment().format("YYYYMMSSHHmmss")}.${cleanExportType}`;

    ////------------------- Logic for parameters and formulas pass from -argFile ::: Start
    const paramFormulaStr = ` ${data.parameters} ${data.formulas} `.trim();
    let tempFilePath: string | null = null;
    let cmdParams = '';

    if (paramFormulaStr.length > 500) {
      const tempFileName = `args_${cleanSessionCode}_${moment().format("HHmmssSS")}_${Math.floor(Math.random() * 1000)}.txt`;
      tempFilePath = path.resolve(this.reportAssetsPath, tempFileName);
      fs.writeFileSync(tempFilePath, paramFormulaStr, 'utf8');
      cmdParams = `-argfile "${tempFilePath}" `;
      console.log(`Parameters/formulas length > 100. Wrote to unique temp file: ${tempFilePath}`);
    } else {
      cmdParams = `${data.parameters} ${data.formulas} `;
    }
    ////------------------- Logic for parameters and formulas pass from -argFile ::: End

    const crexportCommand = `-F "${this.reportAssetsPath + '/rpt/' + data.fileName}" ` +
      `-U ${data?.isUserDB ? userDbUser : dbUser} ` +
      passwordArg +
      `-S "${serverArgVal}" ` +
      `-d "${data?.isUserDB ? userDbDatabase : dbDatabase}" ` +
      ` ${cmdParams} ` +
      `-O "${this.reportAssetsPath + '/output/' + outputDocx}" ` +
      `-E ${data.exportType ?? "pdf"}`;
    console.log(crexportCommand);


    const args = crexportCommand.match(/"([^"]+)"|[^ ]+/g).map((arg) => arg.replace(/^"|"$/g, ''));
    let filePath = path.resolve(this.reportAssetsPath, __CREXPORT);
    console.log(filePath)
    try {
      await this.runProcess(`"${filePath}"`, args);
    } finally {
      ///////////    ////------------------- -argFile Cleanup
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        try {
          fs.unlinkSync(tempFilePath);
          console.log(`Deleted temporary args file: ${tempFilePath}`);
        } catch (unlinkErr) {
          console.error(`Failed to delete temporary args file: ${tempFilePath}`, unlinkErr);
        }
      }
    }
    const relativePath = path.relative(process.cwd(), path.resolve(this.reportAssetsPath, 'output', outputDocx)).replace(/\\/g, '/');
    return { filename: outputDocx, filePath: relativePath };
  }

  private runProcess(command: string, args: string[]): Promise<void> {
    let forM = args.map(arg => `"${arg}"`);
    return new Promise((resolve, reject) => {
      const child = spawn(command, forM, { shell: true });
      child.stdout.on('data', (data) => {
        console.log(`${command} stdout: ${data}`);
      });

      child.stderr.on('data', (data) => {
        console.error(`${command} stderr: ${data}`);
      });

      child.on('error', (err) => {
        console.error(`Failed to start ${command} process:`, err);
        reject(err);
      });

      child.on('close', (code) => {
        console.log(`${command} process exited with code ${code}`);
        if (code !== 0) {
          reject(new Error(`${command} process failed with exit code ${code}`));
        } else {
          resolve();
        }
      });
    });
  }


  private formatServerParam(server: string, port: string): string {
    let host = (server || 'localhost').trim();
    console.log(`${port}` || '')
    let p = (`${port}` || '').trim();

    if (host.includes(',')) {
      const parts = host.split(',');
      host = parts[0].trim();
      p = parts[1].trim();
    } else if (host.includes(':')) {
      const parts = host.split(':');
      host = parts[0].trim();
      p = parts[1].trim();
    }

    // Replace forward slashes with backslashes for SQL Server instance naming
    if (host.includes('/')) {
      host = host.replace(/\//g, '\\');
    }

    // If it contains a backslash, it is a named instance (e.g. Host\Instance)
    if (host.includes('\\')) {
      return host;
    }

    return `tcp:${host},${p || '1433'}`;
  }

  //------------ Create Pdf End

  //------------- Downalod PDF
  // http://192.168.1.234:8087/report/getReport?fileName=test.pdf 
  async getReport(fileName: any) {
    this.reportAssetsPath = path.resolve(__dirname, '../assets/report/');
    return await path.resolve(this.reportAssetsPath + "/output/", fileName);
  }

  ///--------------------- cleanup service ---------- auto delete files:: start 
  private outputPath = path.resolve(__dirname, '../assets/report/output');
  private logFile = path.resolve(this.outputPath, 'cleanup-log.txt');

  onModuleInit() {
    this.deleteFilesAndLog(); ///--------- delete files when backend start or restart 
    this.scheduleCleanupJob();
  }

  private scheduleCleanupJob() {
    // Schedule at 12:00 AM daily
    cron.schedule('0 0 * * *', () => {
      // NEW — Every 1 minute
      // cron.schedule('* * * * *', () => {
      console.log(`************************** Auto Cleanup Report Output Start (${moment().format("DD/MM/YYYY HH:mm:ss")}) ***************************`)
      this.deleteFilesAndLog();
    });
  }

  private deleteFilesAndLog() {
    const extensionsToDelete = ['.pdf', '.xls', '.xlsdata', '.doc', '.csv'];
    const timestamp = new Date().toISOString();

    // Ensure log directory exists
    const logDir = path.dirname(this.logFile);
    fs.mkdirSync(logDir, { recursive: true });

    let logEntries: string[] = [];

    // Ensure output directory exists before reading
    if (!fs.existsSync(this.outputPath)) {
      const errorMsg = `[${timestamp}] ERROR: Output directory not found: ${this.outputPath}\n`;
      fs.appendFileSync(this.logFile, errorMsg);
      console.error(errorMsg);
      return;
    }

    fs.readdir(this.outputPath, (err, files) => {
      if (err) {
        const errorMsg = `[${timestamp}] ERROR reading directory: ${err.message}\n`;
        fs.appendFileSync(this.logFile, errorMsg);
        console.error(errorMsg);
        return;
      }

      files.forEach((file) => {
        const ext = path.extname(file).toLowerCase();
        if (extensionsToDelete.includes(ext)) {
          const fullPath = path.join(this.outputPath, file);
          fs.unlink(fullPath, (err) => {
            if (err) {
              const failMsg = `[${timestamp}] FAILED to delete ${file}: ${err.message}\n`;
              fs.appendFileSync(this.logFile, failMsg);
              console.error(failMsg);
            } else {
              const successMsg = `[${timestamp}] Deleted: ${file} --- (${fullPath})\n`;
              logEntries.push(successMsg);
              console.log(successMsg);
              fs.appendFileSync(this.logFile, successMsg);
            }
          });
        }
      });

      if (logEntries.length === 0) {
        fs.appendFileSync(this.logFile, `[${timestamp}] No files matched for deletion.\n`);
      }
    });
  }
  ///--------------------- cleanup service ---------- auto delete files  ::End

  // async sendReportOnWhatsApp(mobile: string, msg: string, fileName: string, fileLink?: string) {
  //   let dsConfig = [];
  //   if (getCompanyId()) {
  //     dsConfig = await this.config.executeQuery(`SELECT CODE,API_URL,API_USER,PASSWORD,CLIENT_ID,PARAMETER_NAME FROM CNFAPIGSPI WHERE CODE=901 AND API_TYPE=300 AND API_SUBTYPE=102 AND STATUS_CODE=0`);
  //   }

  //   if (dsConfig?.length == 0) {
  //     dsConfig = __WHATSAPP_CONFIG;
  //     dsConfig[0]["PARAMETER_NAME"] = dsConfig[0].PARAMETER_NAME;
  //   }

  //   if (dsConfig && dsConfig.length > 0) {
  //     //---------------- send through WhatsApp
  //     let apiObject = {
  //       "to": [
  //         `91${mobile}`
  //       ],
  //       "template": {
  //         "name": dsConfig?.[0]?.PARAMETER_NAME,
  //         "language": {
  //           "code": "en"
  //         },
  //         "components": [
  //           {
  //             "type": "header",
  //             "parameters": [
  //               {
  //                 "type": "document",
  //                 "document": {
  //                   "link": fileLink,
  //                   "filename": fileName ?? "Document.pdf"
  //                 }
  //               }
  //             ]
  //           },
  //           {
  //             "type": "body",
  //             "parameters": [
  //               {
  //                 "type": "text",
  //                 "parameter_name": "1",
  //                 "text": msg
  //               }
  //             ]
  //           }
  //         ]
  //       }
  //     }
  //     await this.msgSenderService.sendWhatsAppMessage(apiObject);
  //   }
  //   return { status: true, message: 'OTP sent successfully' };
  // }
}
