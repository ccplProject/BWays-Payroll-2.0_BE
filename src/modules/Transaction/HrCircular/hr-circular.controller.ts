import { Body, Controller, Get, Param, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { Public } from '../../../auth/Public';
import { HrCircularService } from './hr-circular.service';

@Controller()
export class HrCircularController {
  constructor(private readonly service: HrCircularService) {}

  @Public()
  @Post('hr-circular/save')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async save(@Body() body: any, @UploadedFile() file?: Express.Multer.File) {
    return await this.service.save(body, file);
  }

  @Public()
  @Post('hr-circular/toggle-status')
  async toggleStatus(@Body() body: any) {
    return await this.service.toggleStatus(body);
  }

  @Public()
  @Post('hr-circular/delete')
  async softDelete(@Body() body: any) {
    return await this.service.softDelete(body);
  }

  @Public()
  @Get('hr-circular/list')
  async listForAdmin() {
    return await this.service.listForAdmin();
  }

  @Public()
  @Get('hr-circular/file/:tranNo')
  async getAdminFile(@Param('tranNo') tranNo: string, @Res() res: Response) {
    const file = await this.service.getFile(tranNo);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
    return res.sendFile(file.absPath);
  }

  @Public()
  @Get('app/hr-circular/list')
  async listForMobile() {
    return await this.service.listForMobile();
  }

  @Public()
  @Get('app/hr-circular/file/:tranNo')
  async getMobileFile(@Param('tranNo') tranNo: string, @Res() res: Response) {
    const file = await this.service.getFile(tranNo);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
    return res.sendFile(file.absPath);
  }
}
