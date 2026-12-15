import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Monitor, Pause, Play, RefreshCw } from 'lucide-react';
import { Modal } from './Modal';
import { sessionApi, type BrowserScheduleConfig, type BrowserScreenshotResponse, type Session } from '../services/api';
import { useToast } from '../hooks/useToast';

interface BrowserMonitorModalProps {
  session: Session;
  canWrite: boolean;
  onClose: () => void;
  onSessionChanged: () => void;
}

export function BrowserMonitorModal({ session, canWrite, onClose, onSessionChanged }: BrowserMonitorModalProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [shot, setShot] = useState<BrowserScreenshotResponse | null>(null);
  const [loadingShot, setLoadingShot] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [schedule, setSchedule] = useState<BrowserScheduleConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);

  const fetchShot = useCallback(async () => {
    try {
      setLoadingShot(true);
      const data = await sessionApi.getBrowserScreenshot(session.id);
      setShot(data);
    } catch {
      setShot({ available: false, reason: t('sessions.browserMonitor.unavailable') });
    } finally {
      setLoadingShot(false);
    }
  }, [session.id, t]);

  const fetchSchedule = useCallback(async () => {
    try {
      const data = await sessionApi.getBrowserSchedule(session.id);
      setSchedule(data);
    } catch (err) {
      toast.error(
        t('sessions.browserMonitor.scheduleTitle'),
        err instanceof Error ? err.message : t('sessions.browserMonitor.loadError'),
      );
    }
  }, [session.id, toast, t]);

  useEffect(() => {
    void fetchShot();
    void fetchSchedule();
  }, [fetchShot, fetchSchedule]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      void fetchShot();
    }, 3000);
    return () => clearInterval(id);
  }, [autoRefresh, fetchShot]);

  const handleSaveSchedule = async () => {
    if (!schedule) return;
    try {
      setSaving(true);
      const updated = await sessionApi.updateBrowserSchedule(session.id, {
        enabled: schedule.enabled,
        pauseAt: schedule.pauseAt,
        resumeAt: schedule.resumeAt,
        keepAliveEnabled: schedule.keepAliveEnabled,
        keepAliveIntervalSec: schedule.keepAliveIntervalSec,
      });
      setSchedule(updated);
      toast.success(t('sessions.browserMonitor.scheduleTitle'), t('sessions.browserMonitor.saveSuccess'));
    } catch (err) {
      toast.error(
        t('sessions.browserMonitor.scheduleTitle'),
        err instanceof Error ? err.message : t('sessions.browserMonitor.saveError'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePauseNow = async () => {
    try {
      setTogglingPause(true);
      const updated = await sessionApi.pauseBrowser(session.id);
      setSchedule(updated);
      toast.success(t('sessions.browserMonitor.pausedTitle'), t('sessions.browserMonitor.pausedDesc'));
      onSessionChanged();
      void fetchShot();
    } catch (err) {
      toast.error(
        t('sessions.browserMonitor.pauseErrorTitle'),
        err instanceof Error ? err.message : t('sessions.browserMonitor.pauseErrorDesc'),
      );
    } finally {
      setTogglingPause(false);
    }
  };

  const handleResumeNow = async () => {
    try {
      setTogglingPause(true);
      const updated = await sessionApi.resumeBrowser(session.id);
      setSchedule(updated);
      toast.success(t('sessions.browserMonitor.resumedTitle'), t('sessions.browserMonitor.resumedDesc'));
      onSessionChanged();
      setTimeout(() => void fetchShot(), 1500);
    } catch (err) {
      toast.error(
        t('sessions.browserMonitor.resumeErrorTitle'),
        err instanceof Error ? err.message : t('sessions.browserMonitor.resumeErrorDesc'),
      );
    } finally {
      setTogglingPause(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={
        <span className="modal-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
          <Monitor size={18} />
          {t('sessions.browserMonitor.title')}
          <span className="session-name">{session.name}</span>
        </span>
      }
      closeLabel={t('common.close')}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            {t('common.close')}
          </button>
          {canWrite && schedule && (
            <button className="btn-primary" onClick={handleSaveSchedule} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" size={16} /> : t('sessions.browserMonitor.saveSchedule')}
            </button>
          )}
        </>
      }
    >
      <div style={{ display: 'grid', gap: '1rem' }}>
        {/* Live Background Browser Window */}
        <div
          style={{
            border: '1px solid var(--border-color, #2a2f3a)',
            borderRadius: '10px',
            padding: '0.75rem',
            background: 'rgba(0, 0, 0, 0.2)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.6rem',
              gap: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <strong style={{ fontSize: '0.9rem' }}>{t('sessions.browserMonitor.liveWindow')}</strong>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}>
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={e => setAutoRefresh(e.target.checked)}
                />
                {t('sessions.browserMonitor.autoRefresh')}
              </label>
              <button className="btn-sm" onClick={() => void fetchShot()} disabled={loadingShot}>
                <RefreshCw size={14} className={loadingShot ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {shot?.available && shot.dataUrl ? (
            <div>
              <img
                src={shot.dataUrl}
                alt={t('sessions.browserMonitor.liveWindow')}
                style={{
                  width: '100%',
                  maxHeight: '280px',
                  objectFit: 'contain',
                  borderRadius: '6px',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              />
              <p className="input-hint" style={{ marginTop: '0.35rem' }}>
                {shot.title} — <code>{shot.url}</code>
              </p>
            </div>
          ) : (
            <div style={{ padding: '1.5rem 0.5rem', textAlign: 'center', opacity: 0.75, fontSize: '0.88rem' }}>
              {shot?.reason || t('sessions.browserMonitor.loadingPreview')}
            </div>
          )}
        </div>

        {/* Instant Pause / Resume Controls */}
        {canWrite && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '0.85rem', opacity: 0.85 }}>
              {t('sessions.browserMonitor.stateLabel')}:{' '}
              <strong>
                {schedule?.paused
                  ? t('sessions.browserMonitor.pausedState')
                  : t(`sessions.status.${session.status}`, { defaultValue: session.status })}
              </strong>
            </span>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                className="btn-secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', whiteSpace: 'nowrap' }}
                onClick={handlePauseNow}
                disabled={togglingPause}
              >
                <Pause size={15} />
                {t('sessions.browserMonitor.pauseNow')}
              </button>
              <button
                className="btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', whiteSpace: 'nowrap' }}
                onClick={handleResumeNow}
                disabled={togglingPause}
              >
                <Play size={15} />
                {t('sessions.browserMonitor.resumeNow')}
              </button>
            </div>
          </div>
        )}

        {/* Daily Auto-Pause & Resume Schedule + Keep-Alive */}
        {schedule && (
          <div className="proxy-form-section" style={{ display: 'grid', gap: '0.65rem' }}>
            <label className="detail-toggle-row" htmlFor="browser-keepalive-toggle">
              <span>{t('sessions.browserMonitor.keepAlive')}</span>
              <input
                id="browser-keepalive-toggle"
                type="checkbox"
                checked={schedule.keepAliveEnabled}
                disabled={!canWrite}
                onChange={e => setSchedule({ ...schedule, keepAliveEnabled: e.target.checked })}
              />
            </label>

            <label className="detail-toggle-row" htmlFor="browser-schedule-toggle">
              <span>{t('sessions.browserMonitor.enableSchedule')}</span>
              <input
                id="browser-schedule-toggle"
                type="checkbox"
                checked={schedule.enabled}
                disabled={!canWrite}
                onChange={e => setSchedule({ ...schedule, enabled: e.target.checked })}
              />
            </label>

            {schedule.enabled && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label htmlFor="browser-pause-at">{t('sessions.browserMonitor.pauseAt')}</label>
                  <input
                    id="browser-pause-at"
                    type="time"
                    value={schedule.pauseAt}
                    disabled={!canWrite}
                    onChange={e => setSchedule({ ...schedule, pauseAt: e.target.value })}
                  />
                </div>
                <div>
                  <label htmlFor="browser-resume-at">{t('sessions.browserMonitor.resumeAt')}</label>
                  <input
                    id="browser-resume-at"
                    type="time"
                    value={schedule.resumeAt}
                    disabled={!canWrite}
                    onChange={e => setSchedule({ ...schedule, resumeAt: e.target.value })}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
