import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { Capability, RequireRole, SessionScoped } from '../auth/decorators/auth.decorators';
import { ApiKeyCapability } from '../auth/api-key-permissions';
import { ApiKeyRole } from '../auth/entities/api-key.entity';
import { SessionIdPipe } from './session-id.pipe';
import {
  SessionBrowserSchedulerService,
  type BrowserScheduleConfig,
} from './session-browser-scheduler.service';

export class UpdateBrowserScheduleDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'pauseAt must be HH:MM (24-hour)' })
  pauseAt?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'resumeAt must be HH:MM (24-hour)' })
  resumeAt?: string;

  @IsOptional()
  @IsBoolean()
  keepAliveEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(3600)
  keepAliveIntervalSec?: number;
}

@ApiExcludeController()
@SessionScoped()
@Controller('sessions/:sessionId/browser')
export class SessionBrowserController {
  constructor(private readonly browserScheduler: SessionBrowserSchedulerService) {}

  @Capability(ApiKeyCapability.SESSIONS_READ)
  @RequireRole(ApiKeyRole.VIEWER)
  @Get('screenshot')
  getScreenshot(@Param('sessionId', SessionIdPipe) sessionId: string) {
    return this.browserScheduler.getLiveScreenshot(sessionId);
  }

  @Capability(ApiKeyCapability.SESSIONS_READ)
  @RequireRole(ApiKeyRole.VIEWER)
  @Get('schedule')
  getSchedule(@Param('sessionId', SessionIdPipe) sessionId: string): Promise<BrowserScheduleConfig> {
    return this.browserScheduler.getSchedule(sessionId);
  }

  @Capability(ApiKeyCapability.SESSIONS_LIFECYCLE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @Put('schedule')
  updateSchedule(
    @Param('sessionId', SessionIdPipe) sessionId: string,
    @Body() dto: UpdateBrowserScheduleDto,
  ): Promise<BrowserScheduleConfig> {
    return this.browserScheduler.updateSchedule(sessionId, dto);
  }

  @Capability(ApiKeyCapability.SESSIONS_LIFECYCLE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @Post('pause')
  @HttpCode(HttpStatus.OK)
  pause(@Param('sessionId', SessionIdPipe) sessionId: string): Promise<BrowserScheduleConfig> {
    return this.browserScheduler.pauseNow(sessionId);
  }

  @Capability(ApiKeyCapability.SESSIONS_LIFECYCLE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @Post('resume')
  @HttpCode(HttpStatus.OK)
  resume(@Param('sessionId', SessionIdPipe) sessionId: string): Promise<BrowserScheduleConfig> {
    return this.browserScheduler.resumeNow(sessionId);
  }
}
