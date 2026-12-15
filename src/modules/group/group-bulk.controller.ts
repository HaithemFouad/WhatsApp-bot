import { BadRequestException, Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsBoolean, IsOptional, IsString } from 'class-validator';
import { Capability, RequireRole, SessionScoped } from '../auth/decorators/auth.decorators';
import { ApiKeyCapability } from '../auth/api-key-permissions';
import { ApiKeyRole } from '../auth/entities/api-key.entity';
import { SessionIdPipe } from '../session/session-id.pipe';
import { GroupService } from './group.service';

export class BulkRemoveParticipantsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  participants!: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  groupIds?: string[];

  @IsOptional()
  @IsBoolean()
  allGroups?: boolean;
}

export function normalizeParticipantId(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes('@')) return trimmed;
  const digits = trimmed.replace(/[^\d]/g, '');
  return digits ? `${digits}@c.us` : trimmed;
}

@ApiExcludeController()
@SessionScoped()
@Controller('sessions/:sessionId/groups')
export class GroupBulkController {
  constructor(private readonly groupService: GroupService) {}

  /**
   * Removes one or more participants (e.g. parent + children) across multiple groups
   * in a single HTTP request, designed for n8n / Academy automation workflows.
   */
  @Capability(ApiKeyCapability.GROUPS_MANAGE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @Post('participants/bulk-remove')
  @HttpCode(HttpStatus.OK)
  async bulkRemoveParticipants(
    @Param('sessionId', SessionIdPipe) sessionId: string,
    @Body() dto: BulkRemoveParticipantsDto,
  ) {
    const participants = dto.participants.map(normalizeParticipantId);

    let targetGroups: string[];
    if (dto.groupIds?.length) {
      targetGroups = dto.groupIds.map(g => (g.includes('@') ? g.trim() : `${g.trim()}@g.us`));
    } else if (dto.allGroups !== false) {
      const groups = await this.groupService.getGroups(sessionId);
      targetGroups = groups.map(g => g.id);
    } else {
      throw new BadRequestException('Provide groupIds or set allGroups to true');
    }

    const removedFrom: Array<{ groupId: string; results: unknown }> = [];
    const failedGroups: Array<{ groupId: string; error: string }> = [];

    for (const groupId of targetGroups) {
      try {
        const results = await this.groupService.removeParticipants(sessionId, groupId, participants);
        removedFrom.push({ groupId, results });
      } catch (err) {
        failedGroups.push({
          groupId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      if (targetGroups.length > 1) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }

    return {
      success: true,
      totalGroups: targetGroups.length,
      participants,
      removedFrom,
      failedGroups,
    };
  }
}
