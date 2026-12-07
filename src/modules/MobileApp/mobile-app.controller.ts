import { Body, Controller, Post } from '@nestjs/common';
import { Public } from '../../auth/Public';
import { MobileAppService } from './mobile-app.service';

@Controller('app')
export class MobileAppController {
    constructor(private readonly mobileAppService: MobileAppService) {}

    @Public()
    @Post('validate_company_code')
    async validateCompanyCode(@Body() body: any) {
        return await this.mobileAppService.validateCompanyCode(body?.companyCode || body?.companyUnique);
    }

    @Public()
    @Post('get_companies')
    async getCompanies(@Body() body: any) {
        return await this.mobileAppService.getCompanies(body);
    }
}

