import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import * as crypto from 'crypto';
import type { Request, Response } from 'express';
import { Public } from '../auth/decorators/auth.decorators';
import { EngineRegistry } from '../../engine/engine-registry.service';
import {
  CloudApiAdapter,
  type MetaWebhookMessage,
  type MetaWebhookStatus,
} from '../../engine/adapters/cloud-api.adapter';

interface MetaWebhookBody {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        messaging_product?: string;
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: Array<{ wa_id: string; profile?: { name?: string } }>;
        messages?: MetaWebhookMessage[];
        statuses?: MetaWebhookStatus[];
      };
    }>;
  }>;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

@ApiExcludeController()
@Controller('webhooks/cloud-api')
export class CloudApiWebhookController {
  constructor(private readonly engineRegistry: EngineRegistry) {}

  private listCloudAdapters(): CloudApiAdapter[] {
    const adapters: CloudApiAdapter[] = [];
    for (const [, engine] of this.engineRegistry.entries()) {
      if (engine instanceof CloudApiAdapter) {
        adapters.push(engine);
      }
    }
    return adapters;
  }

  @Public()
  @Get()
  verify(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') verifyToken: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
    @Res() res: Response,
  ): void {
    if (mode !== 'subscribe' || !verifyToken || !challenge) {
      throw new ForbiddenException('Invalid Meta webhook verification request');
    }

    const matched = this.listCloudAdapters().some(adapter => {
      const expected = adapter.getVerifyToken();
      return expected ? safeEqual(verifyToken, expected) : false;
    });

    if (!matched) {
      throw new ForbiddenException('Verify token did not match any active Cloud API session');
    }

    res.status(HttpStatus.OK).type('text/plain').send(challenge);
  }

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  receive(
    @Body() body: MetaWebhookBody,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Req() req: Request & { rawBody?: Buffer },
  ): { status: 'ok' } {
    if (body?.object !== 'whatsapp_business_account') {
      return { status: 'ok' };
    }

    const adapters = this.listCloudAdapters();
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        const phoneNumberId = change.value?.metadata?.phone_number_id;
        if (!phoneNumberId || !change.value) continue;

        const adapter = adapters.find(a => a.getPhoneNumberId() === phoneNumberId);
        if (!adapter) continue;

        const appSecret = adapter.getAppSecret();
        if (appSecret) {
          const raw = req.rawBody ?? Buffer.from(JSON.stringify(body), 'utf8');
          const expectedSig = `sha256=${crypto.createHmac('sha256', appSecret).update(raw).digest('hex')}`;
          if (!signature || !safeEqual(signature, expectedSig)) {
            throw new ForbiddenException('Invalid X-Hub-Signature-256');
          }
        }

        adapter.handleWebhookChange(change.value);
      }
    }

    return { status: 'ok' };
  }
}
