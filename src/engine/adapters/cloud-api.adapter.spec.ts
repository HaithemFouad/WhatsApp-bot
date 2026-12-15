import { CloudApiAdapter } from './cloud-api.adapter';
import { EngineStatus } from '../interfaces/whatsapp-engine.interface';
import { EngineNotSupportedError } from '../../common/errors/engine-not-supported.error';

describe('CloudApiAdapter', () => {
  const baseConfig = {
    phoneNumberId: '111222333',
    accessToken: 'EAAG-test-token',
    wabaId: '444555666',
    verifyToken: 'verify-123',
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('initializes by verifying phone number with Meta Graph API and transitions to READY', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        id: '111222333',
        display_phone_number: '+20 100 123 4567',
        verified_name: 'My Business',
      }),
    } as Response);

    const adapter = new CloudApiAdapter({
      sessionId: 'sess-1',
      dbSessionId: 'sess-1',
      config: baseConfig,
    });

    const onReady = jest.fn();
    const onStateChanged = jest.fn();
    await adapter.initialize({ onReady, onStateChanged });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(adapter.getStatus()).toBe(EngineStatus.READY);
    expect(adapter.getPhoneNumber()).toBe('201001234567');
    expect(adapter.getPushName()).toBe('My Business');
    expect(onStateChanged).toHaveBeenCalledWith(EngineStatus.READY);
    expect(onReady).toHaveBeenCalledWith('201001234567', 'My Business');
  });

  it('sends text and official template messages via Graph API', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: 'wamid.HBgM...' }] }),
    } as Response);

    const adapter = new CloudApiAdapter({
      sessionId: 'sess-1',
      dbSessionId: 'sess-1',
      config: baseConfig,
    });

    const textRes = await adapter.sendTextMessage('201001234567@c.us', 'Hello Cloud');
    expect(textRes.id).toBe('wamid.HBgM...');

    const tplRes = await adapter.sendTemplateMessage('201001234567@c.us', {
      name: 'hello_world',
      languageCode: 'en_US',
    });
    expect(tplRes.id).toBe('wamid.HBgM...');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('normalizes inbound webhook messages and status acks', () => {
    const adapter = new CloudApiAdapter({
      sessionId: 'sess-1',
      dbSessionId: 'sess-1',
      config: baseConfig,
    });

    const onMessage = jest.fn();
    const onMessageAck = jest.fn();
    (adapter as unknown as { callbacks: unknown }).callbacks = { onMessage, onMessageAck };

    adapter.handleWebhookChange({
      contacts: [{ wa_id: '201112223333', profile: { name: 'Ahmed' } }],
      messages: [
        {
          from: '201112223333',
          id: 'wamid.in.1',
          timestamp: '1700000000',
          type: 'text',
          text: { body: 'Salam' },
        },
      ],
      statuses: [
        {
          id: 'wamid.out.1',
          status: 'read',
          timestamp: '1700000005',
          recipient_id: '201112223333',
        },
      ],
    });

    expect(onMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'wamid.in.1',
        from: '201112223333@c.us',
        body: 'Salam',
      }),
    );
    expect(onMessageAck).toHaveBeenCalledWith('wamid.out.1', 'read', '201112223333@c.us');
  });

  it('throws EngineNotSupportedError for unsupported WhatsApp Web features', async () => {
    const adapter = new CloudApiAdapter({
      sessionId: 'sess-1',
      dbSessionId: 'sess-1',
      config: baseConfig,
    });

    await expect(adapter.getGroups()).rejects.toBeInstanceOf(EngineNotSupportedError);
    await expect(adapter.getChats()).rejects.toBeInstanceOf(EngineNotSupportedError);
  });
});
