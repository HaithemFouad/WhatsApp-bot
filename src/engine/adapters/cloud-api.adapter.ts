import {
  DeliveryStatus,
  EngineEventCallbacks,
  EngineStatus,
  IWhatsAppEngine,
  LocationInput,
  MediaInput,
  MessageResult,
  MessageType,
  ContactCard,
} from '../interfaces/whatsapp-engine.interface';
import { EngineNotSupportedError } from '../../common/errors/engine-not-supported.error';
import { createLogger } from '../../common/services/logger.service';
import type { CloudApiSessionConfig } from '../../modules/session/cloud-api-config.util';
import { DEFAULT_CLOUD_API_VERSION } from '../../modules/session/cloud-api-config.util';

export interface CloudApiAdapterOptions {
  sessionId: string;
  dbSessionId: string;
  config: CloudApiSessionConfig;
}

export interface CloudApiTemplatePayload {
  name: string;
  languageCode: string;
  components?: Array<Record<string, unknown>>;
}

interface GraphSendResponse {
  messages?: Array<{ id: string }>;
  error?: { message?: string; code?: number; error_subcode?: number };
}

interface GraphPhoneResponse {
  id?: string;
  display_phone_number?: string;
  verified_name?: string;
  error?: { message?: string };
}

interface GraphMediaUploadResponse {
  id?: string;
  error?: { message?: string };
}

export interface MetaWebhookMessage {
  from: string;
  id: string;
  timestamp: string;
  type: string;
  text?: { body: string };
  image?: { id: string; mime_type?: string; caption?: string };
  video?: { id: string; mime_type?: string; caption?: string };
  audio?: { id: string; mime_type?: string; voice?: boolean };
  document?: { id: string; mime_type?: string; filename?: string; caption?: string };
  sticker?: { id: string; mime_type?: string };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  reaction?: { message_id: string; emoji: string };
  context?: { id?: string };
  button?: { text?: string; payload?: string };
  interactive?: { button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
}

export interface MetaWebhookStatus {
  id: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: string;
  recipient_id: string;
  errors?: Array<{ code: number; title: string; message?: string }>;
}

/**
 * Official Meta WhatsApp Cloud API adapter implementing `IWhatsAppEngine`.
 *
 * Outbound messages use Meta's Graph API (`/{apiVersion}/{phoneNumberId}/messages`).
 * Inbound messages and delivery statuses are pushed in via `handleWebhookPayload()`
 * from `CloudApiWebhookController`.
 */
export class CloudApiAdapter implements IWhatsAppEngine {
  private readonly logger = createLogger('CloudApiAdapter');
  private readonly sessionId: string;
  private readonly config: CloudApiSessionConfig;
  private readonly apiVersion: string;
  private status: EngineStatus = EngineStatus.DISCONNECTED;
  private phoneNumber: string | null = null;
  private pushName: string | null = null;
  private callbacks: EngineEventCallbacks | null = null;

  constructor(options: CloudApiAdapterOptions) {
    this.sessionId = options.sessionId;
    this.config = options.config;
    this.apiVersion = options.config.apiVersion || DEFAULT_CLOUD_API_VERSION;
  }

  getPhoneNumberId(): string {
    return this.config.phoneNumberId;
  }

  getVerifyToken(): string | undefined {
    return this.config.verifyToken;
  }

  getAppSecret(): string | undefined {
    return this.config.appSecret;
  }

  private unsupported(method: string): Promise<any> {
    return Promise.reject(new EngineNotSupportedError(method));
  }

  private setStatus(status: EngineStatus): void {
    this.status = status;
    this.callbacks?.onStateChanged?.(status);
  }

  private toRecipientDigits(chatId: string): string {
    return chatId.replace(/@(c\.us|s\.whatsapp\.net)$/i, '').replace(/[^\d]/g, '');
  }

  private toNeutralChatId(phoneOrJid: string): string {
    const digits = this.toRecipientDigits(phoneOrJid);
    return digits ? `${digits}@c.us` : phoneOrJid;
  }

  private graphUrl(path: string): string {
    return `https://graph.facebook.com/${this.apiVersion}/${path}`;
  }

  private async graphRequest<T>(path: string, init: RequestInit): Promise<T> {
    const res = await fetch(this.graphUrl(path), {
      ...init,
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        ...(init.headers || {}),
      },
    });
    const data = (await res.json()) as T & { error?: { message?: string } };
    if (!res.ok) {
      throw new Error(data?.error?.message || `Meta Graph API error (${res.status})`);
    }
    return data;
  }

  async initialize(callbacks: EngineEventCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.setStatus(EngineStatus.INITIALIZING);

    try {
      const info = await this.graphRequest<GraphPhoneResponse>(
        `${this.config.phoneNumberId}?fields=display_phone_number,verified_name`,
        { method: 'GET' },
      );

      this.phoneNumber = info.display_phone_number ? info.display_phone_number.replace(/[^\d]/g, '') : null;
      this.pushName = info.verified_name || 'WhatsApp Cloud API';

      this.setStatus(EngineStatus.READY);
      if (this.phoneNumber) {
        this.callbacks?.onReady?.(this.phoneNumber, this.pushName || 'WhatsApp Cloud API');
      }
      this.logger.log(`Cloud API session ready (${this.config.phoneNumberId})`, {
        sessionId: this.sessionId,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.setStatus(EngineStatus.FAILED);
      this.callbacks?.onError?.(msg);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    this.setStatus(EngineStatus.DISCONNECTED);
    this.callbacks = null;
  }

  async logout(): Promise<void> {
    await this.disconnect();
  }

  async destroy(): Promise<void> {
    await this.disconnect();
  }

  async forceDestroy(): Promise<void> {
    await this.disconnect();
  }

  getStatus(): EngineStatus {
    return this.status;
  }

  async probeLiveness(): Promise<boolean> {
    return this.status === EngineStatus.READY;
  }

  getQRCode(): string | null {
    return null;
  }

  requestPairingCode(_phoneNumber: string): Promise<string> {
    return this.unsupported('requestPairingCode');
  }

  getPhoneNumber(): string | null {
    return this.phoneNumber;
  }

  getPushName(): string | null {
    return this.pushName;
  }

  private async sendGraphMessage(payload: Record<string, unknown>): Promise<MessageResult> {
    const res = await this.graphRequest<GraphSendResponse>(`${this.config.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...payload,
      }),
    });

    const msgId = res.messages?.[0]?.id;
    if (!msgId) {
      throw new Error(res.error?.message || 'Meta Graph API did not return a message id');
    }

    return {
      id: msgId,
      timestamp: Math.floor(Date.now() / 1000),
    };
  }

  async sendTextMessage(
    chatId: string,
    text: string,
    _mentions?: string[],
    options?: { linkPreview?: boolean; quotedMessageId?: string },
  ): Promise<MessageResult> {
    const to = this.toRecipientDigits(chatId);
    const body: Record<string, unknown> = {
      to,
      type: 'text',
      text: {
        body: text,
        preview_url: options?.linkPreview ?? false,
      },
    };
    if (options?.quotedMessageId) {
      body.context = { message_id: options.quotedMessageId };
    }
    return this.sendGraphMessage(body);
  }

  async sendTemplateMessage(chatId: string, template: CloudApiTemplatePayload): Promise<MessageResult> {
    const to = this.toRecipientDigits(chatId);
    return this.sendGraphMessage({
      to,
      type: 'template',
      template: {
        name: template.name,
        language: { code: template.languageCode },
        ...(template.components?.length ? { components: template.components } : {}),
      },
    });
  }

  private async uploadOrLinkMedia(media: MediaInput): Promise<{ id?: string; link?: string }> {
    if (typeof media.data === 'string' && /^https?:\/\//i.test(media.data)) {
      return { link: media.data };
    }

    const buffer = Buffer.isBuffer(media.data) ? media.data : Buffer.from(media.data, 'base64');
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append(
      'file',
      new Blob([new Uint8Array(buffer)], { type: media.mimetype || 'application/octet-stream' }),
      media.filename || 'file',
    );

    const res = await this.graphRequest<GraphMediaUploadResponse>(`${this.config.phoneNumberId}/media`, {
      method: 'POST',
      body: form,
    });
    if (!res.id) {
      throw new Error(res.error?.message || 'Failed to upload media to Meta Graph API');
    }
    return { id: res.id };
  }

  private async sendMediaByType(
    chatId: string,
    type: 'image' | 'video' | 'audio' | 'document' | 'sticker',
    media: MediaInput,
  ): Promise<MessageResult> {
    const to = this.toRecipientDigits(chatId);
    const ref = await this.uploadOrLinkMedia(media);
    const mediaPayload: Record<string, unknown> = { ...ref };
    if (media.caption && (type === 'image' || type === 'video' || type === 'document')) {
      mediaPayload.caption = media.caption;
    }
    if (media.filename && type === 'document') {
      mediaPayload.filename = media.filename;
    }

    return this.sendGraphMessage({
      to,
      type,
      [type]: mediaPayload,
    });
  }

  sendImageMessage(chatId: string, media: MediaInput): Promise<MessageResult> {
    return this.sendMediaByType(chatId, 'image', media);
  }

  sendVideoMessage(chatId: string, media: MediaInput): Promise<MessageResult> {
    return this.sendMediaByType(chatId, 'video', media);
  }

  sendAudioMessage(chatId: string, media: MediaInput): Promise<MessageResult> {
    return this.sendMediaByType(chatId, 'audio', media);
  }

  sendDocumentMessage(chatId: string, media: MediaInput): Promise<MessageResult> {
    return this.sendMediaByType(chatId, 'document', media);
  }

  sendStickerMessage(chatId: string, media: MediaInput): Promise<MessageResult> {
    return this.sendMediaByType(chatId, 'sticker', media);
  }

  sendLocationMessage(chatId: string, location: LocationInput): Promise<MessageResult> {
    return this.sendGraphMessage({
      to: this.toRecipientDigits(chatId),
      type: 'location',
      location: {
        latitude: location.latitude,
        longitude: location.longitude,
        ...(location.description ? { name: location.description } : {}),
        ...(location.address ? { address: location.address } : {}),
      },
    });
  }

  sendContactMessage(chatId: string, contact: ContactCard): Promise<MessageResult> {
    const phone = contact.number || '';
    return this.sendGraphMessage({
      to: this.toRecipientDigits(chatId),
      type: 'contacts',
      contacts: [
        {
          name: {
            formatted_name: contact.name,
            first_name: contact.name,
          },
          phones: phone ? [{ phone, type: 'CELL' }] : [],
        },
      ],
    });
  }

  replyToMessage(
    chatId: string,
    messageId: string,
    text: string,
    mentions?: string[],
  ): Promise<MessageResult> {
    return this.sendTextMessage(chatId, text, mentions, { quotedMessageId: messageId });
  }

  async reactToMessage(chatId: string, messageId: string, emoji: string): Promise<void> {
    await this.sendGraphMessage({
      to: this.toRecipientDigits(chatId),
      type: 'reaction',
      reaction: {
        message_id: messageId,
        emoji,
      },
    });
  }

  async sendSeen(chatId: string, messageIds?: string[]): Promise<boolean> {
    if (!messageIds?.length) return true;
    await Promise.all(
      messageIds.map(messageId =>
        this.graphRequest(`${this.config.phoneNumberId}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            status: 'read',
            message_id: messageId,
          }),
        }),
      ),
    );
    return true;
  }

  /**
   * Normalizes inbound Meta webhook messages and delivery statuses into OpenWA engine callbacks.
   */
  handleWebhookChange(value: {
    messages?: MetaWebhookMessage[];
    statuses?: MetaWebhookStatus[];
    contacts?: Array<{ wa_id: string; profile?: { name?: string } }>;
  }): void {
    const contactNames = new Map<string, string>();
    for (const c of value.contacts || []) {
      if (c.wa_id && c.profile?.name) {
        contactNames.set(c.wa_id, c.profile.name);
      }
    }

    for (const msg of value.messages || []) {
      const from = this.toNeutralChatId(msg.from);
      const to = this.phoneNumber ? `${this.phoneNumber}@c.us` : `${this.config.phoneNumberId}@c.us`;
      const timestamp = Number(msg.timestamp) || Math.floor(Date.now() / 1000);
      const body =
        msg.text?.body ??
        msg.image?.caption ??
        msg.video?.caption ??
        msg.document?.caption ??
        msg.button?.text ??
        msg.interactive?.button_reply?.title ??
        msg.interactive?.list_reply?.title ??
        '';

      const msgTypeMap: Record<string, MessageType> = {
        text: 'text',
        image: 'image',
        video: 'video',
        audio: 'audio',
        document: 'document',
        sticker: 'sticker',
        location: 'location',
        contacts: 'contact',
      };

      this.callbacks?.onMessage?.({
        id: msg.id,
        from,
        to,
        chatId: from,
        body,
        type: msgTypeMap[msg.type] ?? 'unknown',
        timestamp,
        fromMe: false,
        isGroup: false,
        kind: 'individual',
      });
    }

    for (const st of value.statuses || []) {
      const ackMap: Record<MetaWebhookStatus['status'], DeliveryStatus> = {
        sent: 'sent',
        delivered: 'delivered',
        read: 'read',
        failed: 'failed',
      };
      this.callbacks?.onMessageAck?.(
        st.id,
        ackMap[st.status] ?? 'sent',
        this.toNeutralChatId(st.recipient_id),
      );
    }
  }

  // ── Unsupported capabilities (WhatsApp Web / Baileys only) ────────────────────────────
  sendAlbumMessage(): Promise<{ albumId: string }> { return this.unsupported('sendAlbumMessage'); }
  sendPollMessage(): Promise<MessageResult> { return this.unsupported('sendPollMessage'); }
  forwardMessage(): Promise<MessageResult> { return this.unsupported('forwardMessage'); }
  getMessageReactions(): Promise<any> { return this.unsupported('getMessageReactions'); }
  getMessageReceipts(): Promise<any> { return this.unsupported('getMessageReceipts'); }
  deleteMessage(): Promise<void> { return this.unsupported('deleteMessage'); }
  editMessage(): Promise<MessageResult> { return this.unsupported('editMessage'); }
  starMessage(): Promise<void> { return this.unsupported('starMessage'); }
  votePoll(): Promise<void> { return this.unsupported('votePoll'); }
  clickButton(): Promise<MessageResult> { return this.unsupported('clickButton'); }
  pinMessage(): Promise<void> { return this.unsupported('pinMessage'); }
  unpinMessage(): Promise<void> { return this.unsupported('unpinMessage'); }
  getChatHistory(): Promise<any> { return this.unsupported('getChatHistory'); }
  getContacts(): Promise<any> { return this.unsupported('getContacts'); }
  getContactById(): Promise<any> { return this.unsupported('getContactById'); }
  checkNumberExists(): Promise<boolean> { return this.unsupported('checkNumberExists'); }
  getNumberId(): Promise<string | null> { return this.unsupported('getNumberId'); }
  resolveContactPhone(): Promise<string | null> { return this.unsupported('resolveContactPhone'); }
  getContactLid(): Promise<string | null> { return this.unsupported('getContactLid'); }
  getProfilePicture(): Promise<string | null> { return this.unsupported('getProfilePicture'); }
  blockContact(): Promise<void> { return this.unsupported('blockContact'); }
  unblockContact(): Promise<void> { return this.unsupported('unblockContact'); }
  getBlockedContacts(): Promise<string[]> { return this.unsupported('getBlockedContacts'); }
  upsertContact(): Promise<void> { return this.unsupported('upsertContact'); }
  deleteContact(): Promise<void> { return this.unsupported('deleteContact'); }
  getGroups(): Promise<any> { return this.unsupported('getGroups'); }
  getGroupInfo(): Promise<any> { return this.unsupported('getGroupInfo'); }
  createGroup(): Promise<any> { return this.unsupported('createGroup'); }
  addParticipants(): Promise<any> { return this.unsupported('addParticipants'); }
  removeParticipants(): Promise<any> { return this.unsupported('removeParticipants'); }
  promoteParticipants(): Promise<any> { return this.unsupported('promoteParticipants'); }
  demoteParticipants(): Promise<any> { return this.unsupported('demoteParticipants'); }
  leaveGroup(): Promise<void> { return this.unsupported('leaveGroup'); }
  setGroupSubject(): Promise<void> { return this.unsupported('setGroupSubject'); }
  setGroupDescription(): Promise<void> { return this.unsupported('setGroupDescription'); }
  getGroupInviteCode(): Promise<string> { return this.unsupported('getGroupInviteCode'); }
  revokeGroupInviteCode(): Promise<string> { return this.unsupported('revokeGroupInviteCode'); }
  joinGroupViaInviteCode(): Promise<string> { return this.unsupported('joinGroupViaInviteCode'); }
  getGroupJoinInfo(): Promise<any> { return this.unsupported('getGroupJoinInfo'); }
  setGroupMessagesAdminsOnly(): Promise<void> { return this.unsupported('setGroupMessagesAdminsOnly'); }
  setGroupInfoAdminsOnly(): Promise<void> { return this.unsupported('setGroupInfoAdminsOnly'); }
  setGroupPicture(): Promise<void> { return this.unsupported('setGroupPicture'); }
  deleteGroupPicture(): Promise<void> { return this.unsupported('deleteGroupPicture'); }
  setGroupMemberAddMode(): Promise<void> { return this.unsupported('setGroupMemberAddMode'); }
  setGroupEphemeral(): Promise<void> { return this.unsupported('setGroupEphemeral'); }
  setGroupMemberLabel(): Promise<void> { return this.unsupported('setGroupMemberLabel'); }
  getGroupMembershipRequests(): Promise<any> { return this.unsupported('getGroupMembershipRequests'); }
  approveGroupMembershipRequests(): Promise<any> { return this.unsupported('approveGroupMembershipRequests'); }
  rejectGroupMembershipRequests(): Promise<any> { return this.unsupported('rejectGroupMembershipRequests'); }
  rejectCall(): Promise<void> { return this.unsupported('rejectCall'); }
  createCallLink(): Promise<string> { return this.unsupported('createCallLink'); }
  setProfileName(): Promise<void> { return this.unsupported('setProfileName'); }
  setProfileStatus(): Promise<void> { return this.unsupported('setProfileStatus'); }
  setProfilePicture(): Promise<void> { return this.unsupported('setProfilePicture'); }
  deleteProfilePicture(): Promise<void> { return this.unsupported('deleteProfilePicture'); }
  getLabels(): Promise<any> { return this.unsupported('getLabels'); }
  getLabelById(): Promise<any> { return this.unsupported('getLabelById'); }
  getChatLabels(): Promise<any> { return this.unsupported('getChatLabels'); }
  addLabelToChat(): Promise<void> { return this.unsupported('addLabelToChat'); }
  upsertLabel(): Promise<void> { return this.unsupported('upsertLabel'); }
  deleteLabel(): Promise<void> { return this.unsupported('deleteLabel'); }
  getChatsByLabel(): Promise<any> { return this.unsupported('getChatsByLabel'); }
  removeLabelFromChat(): Promise<void> { return this.unsupported('removeLabelFromChat'); }
  getSubscribedChannels(): Promise<any> { return this.unsupported('getSubscribedChannels'); }
  getChannelById(): Promise<any> { return this.unsupported('getChannelById'); }
  subscribeToChannel(): Promise<any> { return this.unsupported('subscribeToChannel'); }
  unsubscribeFromChannel(): Promise<void> { return this.unsupported('unsubscribeFromChannel'); }
  getChannelMessages(): Promise<any> { return this.unsupported('getChannelMessages'); }
  createChannel(): Promise<any> { return this.unsupported('createChannel'); }
  deleteChannel(): Promise<void> { return this.unsupported('deleteChannel'); }
  muteChannel(): Promise<void> { return this.unsupported('muteChannel'); }
  demoteChannelAdmin(): Promise<void> { return this.unsupported('demoteChannelAdmin'); }
  transferChannelOwnership(): Promise<void> { return this.unsupported('transferChannelOwnership'); }
  getContactStatuses(): Promise<any> { return this.unsupported('getContactStatuses'); }
  getContactStatus(): Promise<any> { return this.unsupported('getContactStatus'); }
  postTextStatus(): Promise<any> { return this.unsupported('postTextStatus'); }
  postImageStatus(): Promise<any> { return this.unsupported('postImageStatus'); }
  postVideoStatus(): Promise<any> { return this.unsupported('postVideoStatus'); }
  postVoiceStatus(): Promise<any> { return this.unsupported('postVoiceStatus'); }
  deleteStatus(): Promise<void> { return this.unsupported('deleteStatus'); }
  getCatalog(): Promise<any> { return this.unsupported('getCatalog'); }
  getProducts(): Promise<any> { return this.unsupported('getProducts'); }
  getProduct(): Promise<any> { return this.unsupported('getProduct'); }
  sendProduct(): Promise<MessageResult> { return this.unsupported('sendProduct'); }
  sendCatalog(): Promise<MessageResult> { return this.unsupported('sendCatalog'); }
  getChats(): Promise<any> { return this.unsupported('getChats'); }
  markUnread(): Promise<boolean> { return this.unsupported('markUnread'); }
  deleteChat(): Promise<boolean> { return this.unsupported('deleteChat'); }
  archiveChat(): Promise<boolean> { return this.unsupported('archiveChat'); }
  pinChat(): Promise<boolean> { return this.unsupported('pinChat'); }
  muteChat(): Promise<void> { return this.unsupported('muteChat'); }
  clearChatMessages(): Promise<boolean> { return this.unsupported('clearChatMessages'); }
  sendChatState(): Promise<void> { return this.unsupported('sendChatState'); }
  setOnlinePresence(): Promise<void> { return this.unsupported('setOnlinePresence'); }
  subscribeToPresence(): Promise<void> { return this.unsupported('subscribeToPresence'); }
}
