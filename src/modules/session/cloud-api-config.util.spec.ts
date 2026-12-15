import {
  deserializeCloudApiConfig,
  serializeCloudApiConfig,
  toPublicCloudApiConfig,
} from './cloud-api-config.util';

describe('cloud-api-config.util', () => {
  const sample = {
    phoneNumberId: '1234567890',
    accessToken: 'EAAG-secret-token',
    wabaId: '99887766',
    appSecret: 'super-secret',
    verifyToken: 'my-verify-token',
  };

  it('round-trips plain config when no encryption key is set', () => {
    const raw = serializeCloudApiConfig(sample, '');
    const decoded = deserializeCloudApiConfig(raw, '');
    expect(decoded).toMatchObject({
      phoneNumberId: sample.phoneNumberId,
      accessToken: sample.accessToken,
      wabaId: sample.wabaId,
      appSecret: sample.appSecret,
      verifyToken: sample.verifyToken,
      apiVersion: 'v21.0',
    });
  });

  it('encrypts and decrypts config with AES-256-GCM when encryption key is provided', () => {
    const key = 'test-master-secret-key';
    const raw = serializeCloudApiConfig(sample, key);
    expect(raw.startsWith('enc:v1:')).toBe(true);
    expect(raw).not.toContain(sample.accessToken);

    const decoded = deserializeCloudApiConfig(raw, key);
    expect(decoded).toMatchObject({
      phoneNumberId: sample.phoneNumberId,
      accessToken: sample.accessToken,
      appSecret: sample.appSecret,
    });

    expect(() => deserializeCloudApiConfig(raw, 'wrong-key')).toThrow();
    expect(() => deserializeCloudApiConfig(raw, '')).toThrow();
  });

  it('masks secrets in public config output', () => {
    const raw = serializeCloudApiConfig(sample, '');
    const pub = toPublicCloudApiConfig(raw);
    expect(pub).toEqual({
      phoneNumberId: '1234567890',
      wabaId: '99887766',
      verifyToken: 'my-verify-token',
      apiVersion: 'v21.0',
      hasAccessToken: true,
      hasAppSecret: true,
    });
    expect(JSON.stringify(pub)).not.toContain(sample.accessToken);
    expect(JSON.stringify(pub)).not.toContain(sample.appSecret);
  });
});
