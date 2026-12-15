import * as crypto from 'crypto';

export const SUPPORTED_ENGINES = ['whatsapp-web.js', 'baileys', 'cloud-api'] as const;
export type SessionEngineType = (typeof SUPPORTED_ENGINES)[number];

export interface CloudApiSessionConfig {
  phoneNumberId: string;
  accessToken: string;
  wabaId?: string;
  appSecret?: string;
  verifyToken?: string;
  apiVersion?: string;
}

export interface CloudApiPublicConfig {
  phoneNumberId: string;
  wabaId: string | null;
  verifyToken: string | null;
  apiVersion: string;
  hasAccessToken: boolean;
  hasAppSecret: boolean;
}

const ENC_PREFIX = 'enc:v1:';
export const DEFAULT_CLOUD_API_VERSION = 'v21.0';

function deriveKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function serializeCloudApiConfig(
  config: CloudApiSessionConfig,
  encryptionKey = process.env.CLOUD_API_ENCRYPTION_KEY,
): string {
  const payload = JSON.stringify({
    ...config,
    apiVersion: config.apiVersion || DEFAULT_CLOUD_API_VERSION,
  });

  if (!encryptionKey) {
    return payload;
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(encryptionKey), iv);
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function deserializeCloudApiConfig(
  raw: string | null | undefined,
  encryptionKey = process.env.CLOUD_API_ENCRYPTION_KEY,
): CloudApiSessionConfig | null {
  if (!raw) return null;

  let jsonText = raw;
  if (raw.startsWith(ENC_PREFIX)) {
    if (!encryptionKey) {
      throw new Error('CLOUD_API_ENCRYPTION_KEY is required to decrypt stored Cloud API credentials');
    }
    const parts = raw.slice(ENC_PREFIX.length).split(':');
    if (parts.length !== 3) {
      throw new Error('Malformed encrypted Cloud API config');
    }
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      deriveKey(encryptionKey),
      Buffer.from(ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    jsonText = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  const parsed = JSON.parse(jsonText) as Partial<CloudApiSessionConfig>;
  if (!parsed || typeof parsed.phoneNumberId !== 'string' || typeof parsed.accessToken !== 'string') {
    return null;
  }
  return {
    phoneNumberId: parsed.phoneNumberId,
    accessToken: parsed.accessToken,
    wabaId: parsed.wabaId,
    appSecret: parsed.appSecret,
    verifyToken: parsed.verifyToken,
    apiVersion: parsed.apiVersion || DEFAULT_CLOUD_API_VERSION,
  };
}

export function toPublicCloudApiConfig(raw: string | null | undefined): CloudApiPublicConfig | null {
  try {
    const config = deserializeCloudApiConfig(raw);
    if (!config) return null;
    return {
      phoneNumberId: config.phoneNumberId,
      wabaId: config.wabaId ?? null,
      verifyToken: config.verifyToken ?? null,
      apiVersion: config.apiVersion || DEFAULT_CLOUD_API_VERSION,
      hasAccessToken: Boolean(config.accessToken),
      hasAppSecret: Boolean(config.appSecret),
    };
  } catch {
    return null;
  }
}
