import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sessionApi, type Session, type SessionEngineType } from '../services/api';
import { isValidProxyUrl } from '../utils/sessionForm';
import { useToast } from './useToast';

export interface UseSessionCreateFormArgs {
  onCreated: (session: Session) => void;
  onFailed: (message: string) => void;
}

export interface SessionCreateForm {
  showCreateModal: boolean;
  setShowCreateModal: (open: boolean) => void;
  newSessionName: string;
  setNewSessionName: (name: string) => void;
  engine: SessionEngineType | '';
  setEngine: (engine: SessionEngineType | '') => void;
  cloudPhoneNumberId: string;
  setCloudPhoneNumberId: (value: string) => void;
  cloudAccessToken: string;
  setCloudAccessToken: (value: string) => void;
  cloudWabaId: string;
  setCloudWabaId: (value: string) => void;
  cloudAppSecret: string;
  setCloudAppSecret: (value: string) => void;
  cloudVerifyToken: string;
  setCloudVerifyToken: (value: string) => void;
  useProxy: boolean;
  setUseProxy: (enabled: boolean) => void;
  proxyUrl: string;
  setProxyUrl: (url: string) => void;
  creating: boolean;
  handleCreate: () => Promise<void>;
}

/**
 * Owns the "New Session" modal: its open/closed state, the typed name, engine selection,
 * optional Cloud API credentials, and the in-flight `creating` flag.
 */
export function useSessionCreateForm({ onCreated, onFailed }: UseSessionCreateFormArgs): SessionCreateForm {
  const { t } = useTranslation();
  const toast = useToast();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');
  const [engine, setEngine] = useState<SessionEngineType | ''>('');
  const [cloudPhoneNumberId, setCloudPhoneNumberId] = useState('');
  const [cloudAccessToken, setCloudAccessToken] = useState('');
  const [cloudWabaId, setCloudWabaId] = useState('');
  const [cloudAppSecret, setCloudAppSecret] = useState('');
  const [cloudVerifyToken, setCloudVerifyToken] = useState('');
  const [useProxy, setUseProxy] = useState(false);
  const [proxyUrl, setProxyUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const draftEdits = useRef(0);
  const edited =
    <T>(set: (value: T) => void) =>
    (value: T) => {
      draftEdits.current += 1;
      set(value);
    };

  const resetSensitiveFields = () => {
    setUseProxy(false);
    setProxyUrl('');
    setEngine('');
    setCloudPhoneNumberId('');
    setCloudAccessToken('');
    setCloudWabaId('');
    setCloudAppSecret('');
    setCloudVerifyToken('');
  };

  useEffect(() => {
    if (!showCreateModal) resetSensitiveFields();
  }, [showCreateModal]);

  const handleCreate = async () => {
    if (!newSessionName.trim()) return;
    if (useProxy && !isValidProxyUrl(proxyUrl.trim())) return;
    if (engine === 'cloud-api' && (!cloudPhoneNumberId.trim() || !cloudAccessToken.trim())) return;

    const submittedAt = draftEdits.current;
    try {
      setCreating(true);
      const newSession = await sessionApi.create(newSessionName, {
        ...(useProxy && proxyUrl.trim() ? { proxyUrl: proxyUrl.trim() } : {}),
        ...(engine ? { engine } : {}),
        ...(engine === 'cloud-api'
          ? {
              cloudApiConfig: {
                phoneNumberId: cloudPhoneNumberId.trim(),
                accessToken: cloudAccessToken.trim(),
                ...(cloudWabaId.trim() ? { wabaId: cloudWabaId.trim() } : {}),
                ...(cloudAppSecret.trim() ? { appSecret: cloudAppSecret.trim() } : {}),
                ...(cloudVerifyToken.trim() ? { verifyToken: cloudVerifyToken.trim() } : {}),
              },
            }
          : {}),
      });
      if (draftEdits.current === submittedAt) {
        setNewSessionName('');
        resetSensitiveFields();
        setShowCreateModal(false);
      }
      toast.success(t('sessions.create.successTitle'), t('sessions.create.successDesc', { name: newSession.name }));
      onCreated(newSession);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('sessions.create.errorDefault');
      toast.error(t('sessions.create.errorTitle'), msg);
      onFailed(msg);
    } finally {
      setCreating(false);
    }
  };

  return {
    showCreateModal,
    setShowCreateModal: (open: boolean) => {
      if (open) draftEdits.current += 1;
      setShowCreateModal(open);
    },
    newSessionName,
    setNewSessionName: edited(setNewSessionName),
    engine,
    setEngine: edited(setEngine),
    cloudPhoneNumberId,
    setCloudPhoneNumberId: edited(setCloudPhoneNumberId),
    cloudAccessToken,
    setCloudAccessToken: edited(setCloudAccessToken),
    cloudWabaId,
    setCloudWabaId: edited(setCloudWabaId),
    cloudAppSecret,
    setCloudAppSecret: edited(setCloudAppSecret),
    cloudVerifyToken,
    setCloudVerifyToken: edited(setCloudVerifyToken),
    useProxy,
    setUseProxy: edited(setUseProxy),
    proxyUrl,
    setProxyUrl: edited(setProxyUrl),
    creating,
    handleCreate,
  };
}
