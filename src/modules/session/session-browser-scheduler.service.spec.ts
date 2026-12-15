import {
  isWithinPauseWindow,
  SessionBrowserSchedulerService,
} from './session-browser-scheduler.service';
import { EngineRegistry } from '../../engine/engine-registry.service';
import type { Repository } from 'typeorm';
import type { Session } from './entities/session.entity';
import type { SessionService } from './session.service';

describe('SessionBrowserSchedulerService', () => {
  it('evaluates same-day and overnight pause windows accurately', () => {
    // Same-day window: 14:00 -> 16:00
    expect(isWithinPauseWindow(14 * 60, '14:00', '16:00')).toBe(true);
    expect(isWithinPauseWindow(15 * 60 + 59, '14:00', '16:00')).toBe(true);
    expect(isWithinPauseWindow(16 * 60, '14:00', '16:00')).toBe(false);
    expect(isWithinPauseWindow(13 * 60, '14:00', '16:00')).toBe(false);

    // Overnight window: 23:00 -> 08:00
    expect(isWithinPauseWindow(23 * 60 + 30, '23:00', '08:00')).toBe(true);
    expect(isWithinPauseWindow(2 * 60, '23:00', '08:00')).toBe(true);
    expect(isWithinPauseWindow(8 * 60, '23:00', '08:00')).toBe(false);
    expect(isWithinPauseWindow(12 * 60, '23:00', '08:00')).toBe(false);
  });

  it('auto-pauses a running session inside its pause window and auto-resumes outside', async () => {
    const sessionRow = {
      id: 'sess-1',
      name: 'bot-1',
      config: {
        browserSchedule: {
          enabled: true,
          pauseAt: '23:00',
          resumeAt: '08:00',
          keepAliveEnabled: false,
          keepAliveIntervalSec: 60,
          paused: false,
        },
      },
    } as unknown as Session;

    const repo = {
      find: jest.fn(async () => [sessionRow]),
      update: jest.fn(async (_id: string, patch: { config: Record<string, unknown> }) => {
        sessionRow.config = patch.config;
      }),
    } as unknown as Repository<Session>;

    const registry = new EngineRegistry();
    registry.set('sess-1', {} as never);

    const sessionService = {
      findOne: jest.fn(async () => sessionRow),
      stop: jest.fn(async () => {
        registry.delete('sess-1');
        return sessionRow;
      }),
      start: jest.fn(async () => {
        registry.set('sess-1', {} as never);
        return sessionRow;
      }),
    } as unknown as SessionService;

    const scheduler = new SessionBrowserSchedulerService(repo, sessionService, registry);

    // 23:15 -> inside pause window -> should stop
    await scheduler.tick(new Date(2026, 11, 5, 23, 15, 0));
    expect(sessionService.stop).toHaveBeenCalledWith('sess-1');
    expect((sessionRow.config.browserSchedule as { paused: boolean }).paused).toBe(true);

    // 08:05 -> outside pause window -> should start
    await scheduler.tick(new Date(2026, 11, 6, 8, 5, 0));
    expect(sessionService.start).toHaveBeenCalledWith('sess-1', { explicit: true });
    expect((sessionRow.config.browserSchedule as { paused: boolean }).paused).toBe(false);
  });
});
