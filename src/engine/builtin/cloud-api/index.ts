import { PluginContext, PluginType, IEnginePlugin } from '../../../core/plugins';
import { IWhatsAppEngine } from '../../interfaces/whatsapp-engine.interface';
import { CloudApiAdapter } from '../../adapters/cloud-api.adapter';
import type { CloudApiSessionConfig } from '../../../modules/session/cloud-api-config.util';

export class CloudApiPlugin implements IEnginePlugin {
  type = PluginType.ENGINE as const;

  onLoad(context: PluginContext): Promise<void> {
    context.logger.log('WhatsApp Cloud API engine plugin loaded');
    return Promise.resolve();
  }

  onEnable(context: PluginContext): Promise<void> {
    context.logger.log('WhatsApp Cloud API engine plugin enabled');
    return Promise.resolve();
  }

  onDisable(context: PluginContext): Promise<void> {
    context.logger.log('WhatsApp Cloud API engine plugin disabled');
    return Promise.resolve();
  }

  createEngine(config: Record<string, unknown>): IWhatsAppEngine {
    const sessionId = config.sessionId as string;
    const dbSessionId = config.dbSessionId as string;
    const cloudApiConfig = config.cloudApiConfig as CloudApiSessionConfig | undefined;

    if (!cloudApiConfig?.phoneNumberId || !cloudApiConfig?.accessToken) {
      throw new Error(`Session '${sessionId}' is missing Cloud API credentials (phoneNumberId/accessToken).`);
    }

    return new CloudApiAdapter({
      sessionId,
      dbSessionId,
      config: cloudApiConfig,
    });
  }

  getFeatures(): string[] {
    return [
      'text-messages',
      'media-messages',
      'location-messages',
      'contact-messages',
      'message-replies',
      'message-reactions',
      'official-templates',
    ];
  }
}
