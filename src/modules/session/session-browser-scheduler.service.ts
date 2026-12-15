import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Session } from './entities/session.entity';
import { SessionService } from './session.service';
import { EngineRegistry } from '../../engine/engine-registry.service';
import { WhatsAppWebJsAdapter } from '../../engine/adapters/whatsapp-web-js.adapter';
import { createLogger } from '../../common/services/logger.service';

export interface BrowserScheduleConfig {
  enabled: boolean;
  pauseAt: string;
  resumeAt: string;
  keepAliveEnabled: boolean;
  keepAliveIntervalSec: number;
  paused: boolean;
  lastAutoActionAt?: string;
}

export const DEFAULT_BROWSER_SCHEDULE: BrowserScheduleConfig = {
  enabled: false,
  pauseAt: '23:00',
  resumeAt: '08:00',
  keepAliveEnabled: true,
  keepAliveIntervalSec: 60,
  paused: false,
};

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function toMinutes(hhmm: string): number {
  const m = hhmm.match(HHMM_RE);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Returns true if `nowMinutes` falls inside `[pauseAt, resumeAt)`, supporting both
 * same-day windows (e.g. 14:00 -> 16:00) and overnight windows (e.g. 23:00 -> 08:00).
 */
export function isWithinPauseWindow(nowMinutes: number, pauseAt: string, resumeAt: string): boolean {
  const start = toMinutes(pauseAt);
  const end = toMinutes(resumeAt);
  if (start < 0 || end < 0 || start === end) return false;
  if (start < end) {
    return nowMinutes >= start && nowMinutes < end;
  }
  return nowMinutes >= start || nowMinutes < end;
}

export function extractBrowserSchedule(config: Record<string, unknown> | undefined): BrowserScheduleConfig {
  const raw = (config?.browserSchedule ?? {}) as Partial<BrowserScheduleConfig>;
  return {
    enabled: Boolean(raw.enabled),
    pauseAt: typeof raw.pauseAt === 'string' && HHMM_RE.test(raw.pauseAt) ? raw.pauseAt : DEFAULT_BROWSER_SCHEDULE.pauseAt,
    resumeAt:
      typeof raw.resumeAt === 'string' && HHMM_RE.test(raw.resumeAt) ? raw.resumeAt : DEFAULT_BROWSER_SCHEDULE.resumeAt,
    keepAliveEnabled: raw.keepAliveEnabled !== undefined ? Boolean(raw.keepAliveEnabled) : true,
    keepAliveIntervalSec:
      typeof raw.keepAliveIntervalSec === 'number' && raw.keepAliveIntervalSec >= 15 && raw.keepAliveIntervalSec <= 3600
        ? Math.floor(raw.keepAliveIntervalSec)
        : DEFAULT_BROWSER_SCHEDULE.keepAliveIntervalSec,
    paused: Boolean(raw.paused),
    lastAutoActionAt: typeof raw.lastAutoActionAt === 'string' ? raw.lastAutoActionAt : undefined,
  };
}

@Injectable()
export class SessionBrowserSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = createLogger('SessionBrowserScheduler');
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;
  private readonly lastKeepAliveAt = new Map<string, number>();

  constructor(
    @InjectRepository(Session, 'data')
    private readonly sessionRepository: Repository<Session>,
    private readonly sessionService: SessionService,
    private readonly engineRegistry: EngineRegistry,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, 30_000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async getSchedule(sessionId: string): Promise<BrowserScheduleConfig> {
    const session = await this.sessionService.findOne(sessionId);
    return extractBrowserSchedule(session.config);
  }

  async updateSchedule(
    sessionId: string,
    patch: Partial<Omit<BrowserScheduleConfig, 'lastAutoActionAt'>>,
  ): Promise<BrowserScheduleConfig> {
    const session = await this.sessionService.findOne(sessionId);
    const current = extractBrowserSchedule(session.config);
    const next: BrowserScheduleConfig = {
      ...current,
      ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
      ...(patch.pauseAt !== undefined && HHMM_RE.test(patch.pauseAt) ? { pauseAt: patch.pauseAt } : {}),
      ...(patch.resumeAt !== undefined && HHMM_RE.test(patch.resumeAt) ? { resumeAt: patch.resumeAt } : {}),
      ...(patch.keepAliveEnabled !== undefined ? { keepAliveEnabled: Boolean(patch.keepAliveEnabled) } : {}),
      ...(patch.keepAliveIntervalSec !== undefined
        ? { keepAliveIntervalSec: Math.min(3600, Math.max(15, Math.floor(patch.keepAliveIntervalSec))) }
        : {}),
      ...(patch.paused !== undefined ? { paused: Boolean(patch.paused) } : {}),
    };

    const nextConfig = { ...(session.config || {}), browserSchedule: next };
    await this.sessionRepository.update(session.id, { config: nextConfig });
    return next;
  }

  async pauseNow(sessionId: string): Promise<BrowserScheduleConfig> {
    const session = await this.sessionService.findOne(sessionId);
    if (this.engineRegistry.has(session.id) || this.engineRegistry.initializing.has(session.id)) {
      await this.sessionService.stop(session.id);
    }
    return this.updateSchedule(session.id, { paused: true });
  }

  async resumeNow(sessionId: string): Promise<BrowserScheduleConfig> {
    const session = await this.sessionService.findOne(sessionId);
    const updated = await this.updateSchedule(session.id, { paused: false });
    if (!this.engineRegistry.has(session.id) && !this.engineRegistry.initializing.has(session.id)) {
      await this.sessionService.start(session.id, { explicit: true });
    }
    return updated;
  }

  async getLiveScreenshot(sessionId: string): Promise<{
    available: boolean;
    reason?: string;
    dataUrl?: string;
    url?: string;
    title?: string;
    timestamp?: number;
  }> {
    await this.sessionService.findOne(sessionId);
    const engine = this.engineRegistry.get(sessionId);
    if (!engine) {
      return { available: false, reason: 'Session browser is not running (stopped or paused).' };
    }
    if (!(engine instanceof WhatsAppWebJsAdapter)) {
      return { available: false, reason: 'Live browser view is only available for whatsapp-web.js sessions.' };
    }
    const shot = await engine.captureBrowserScreenshot();
    if (!shot) {
      return { available: false, reason: 'Browser page is initializing or unavailable.' };
    }
    return { available: true, ...shot };
  }

  async tick(now = new Date()): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const sessions = await this.sessionRepository.find();
      const nowMinutes = now.getHours() * 60 + now.getMinutes();

      for (const session of sessions) {
        const schedule = extractBrowserSchedule(session.config);

        if (schedule.enabled) {
          const inPauseWindow = isWithinPauseWindow(nowMinutes, schedule.pauseAt, schedule.resumeAt);
          const isRunning = this.engineRegistry.has(session.id);

          if (inPauseWindow && isRunning && !schedule.paused) {
            this.logger.log(`Auto-pausing session '${session.name}' per daily schedule (${schedule.pauseAt})`, {
              sessionId: session.id,
            });
            await this.sessionService.stop(session.id);
            await this.saveScheduleState(session, {
              ...schedule,
              paused: true,
              lastAutoActionAt: now.toISOString(),
            });
            continue;
          }

          if (!inPauseWindow && schedule.paused && !isRunning && !this.engineRegistry.initializing.has(session.id)) {
            this.logger.log(`Auto-resuming session '${session.name}' per daily schedule (${schedule.resumeAt})`, {
              sessionId: session.id,
            });
            await this.saveScheduleState(session, {
              ...schedule,
              paused: false,
              lastAutoActionAt: now.toISOString(),
            });
            await this.sessionService.start(session.id, { explicit: true });
            continue;
          }
        }

        if (schedule.keepAliveEnabled) {
          const engine = this.engineRegistry.get(session.id);
          if (engine instanceof WhatsAppWebJsAdapter) {
            const last = this.lastKeepAliveAt.get(session.id) ?? 0;
            if (now.getTime() - last >= schedule.keepAliveIntervalSec * 1000) {
              this.lastKeepAliveAt.set(session.id, now.getTime());
              await engine.performKeepAliveActivity().catch(() => false);
            }
          }
        }
      }
    } catch (error) {
      this.logger.warn(
        `Browser scheduler tick error: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.ticking = false;
    }
  }

  private async saveScheduleState(session: Session, schedule: BrowserScheduleConfig): Promise<void> {
    const nextConfig = { ...(session.config || {}), browserSchedule: schedule };
    await this.sessionRepository.update(session.id, { config: nextConfig });
  }
}
