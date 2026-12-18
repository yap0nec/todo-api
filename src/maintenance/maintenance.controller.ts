import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import { ApiKeyGuard } from './api-key.guard.js';
import { MaintenanceService } from './maintenance.service.js';

// Службовий маршрут: замість JWT потрібен заголовок x-api-key
@ApiTags('maintenance')
@ApiSecurity('api-key')
@Public()
@UseGuards(ApiKeyGuard)
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Post('cleanup')
  @HttpCode(200)
  @ApiOperation({ summary: 'Запустити нічне очищення вручну' })
  cleanup() {
    return this.maintenance.cleanup();
  }
}
