import * as crypto from 'crypto';
import { ForbiddenException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CloudApiWebhookController } from './cloud-api-webhook.controller';
import { EngineRegistry } from '../../engine/engine-registry.service';
import { CloudApiAdapter } from '../../engine/adapters/cloud-api.adapter';

describe('CloudApiWebhookController', () => {
  let registry: EngineRegistry;
  let controller: CloudApiWebhookController;
  let adapter: CloudApiAdapter;

  beforeEach(() => {
    registry = new EngineRegistry();
    adapter = new CloudApiAdapter({
      sessionId: 'sess-1',
      dbSessionId: 'sess-1',
      config: {
        phoneNumberId: '111222333',
        accessToken: 'EAAG-test',
        verifyToken: 'my-verify-token',
        appSecret: 'my-app-secret',
      },
    });
    registry.set('sess-1', adapter);
    controller = new CloudApiWebhookController(registry);
  });

  it('verifies Meta webhook challenge when verify_token matches an active adapter', () => {
    const send = jest.fn();
    const type = jest.fn(() => ({ send }));
    const status = jest.fn(() => ({ type }));
    const res = { status } as unknown as Response;

    controller.verify('subscribe', 'my-verify-token', '123456', res);
    expect(status).toHaveBeenCalledWith(200);
    expect(send).toHaveBeenCalledWith('123456');
  });

  it('rejects Meta webhook challenge when verify_token does not match', () => {
    const res = {} as Response;
    expect(() => controller.verify('subscribe', 'wrong-token', '123456', res)).toThrow(ForbiddenException);
  });

  it('verifies X-Hub-Signature-256 and routes webhook change to matching adapter', () => {
    const spy = jest.spyOn(adapter, 'handleWebhookChange').mockImplementation(() => {});
    const payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: '111222333' },
                messages: [
                  {
                    from: '201001234567',
                    id: 'wamid.1',
                    timestamp: '1700000000',
                    type: 'text',
                    text: { body: 'Hi' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
    const sig = `sha256=${crypto.createHmac('sha256', 'my-app-secret').update(rawBody).digest('hex')}`;

    const result = controller.receive(payload, sig, { rawBody } as Request & { rawBody?: Buffer });
    expect(result).toEqual({ status: 'ok' });
    expect(spy).toHaveBeenCalledTimes(1);

    expect(() =>
      controller.receive(payload, 'sha256=deadbeef', { rawBody } as Request & { rawBody?: Buffer }),
    ).toThrow(ForbiddenException);
  });
});
