export type ChatMessageType = 'TEXT' | 'VOICE' | 'DOCUMENT';
export type ChatMessageDeliveryStatus = 'sending' | 'sent' | 'failed';

export interface ChatMessage {
  id: string;
  senderId: string;
  /** Team of coaches (TEAM-07): set when an assistant of the head coach wrote the message. */
  senderName?: string | null;
  senderRole?: 'ASSISTANT' | string | null;
  content: string;
  createdAt: string;
  conversationId: string;

  type?: ChatMessageType | string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentSize?: number;
  durationSeconds?: number;
  /** Messages audit 2026-12-25 (G5): removed by YoCoach moderation after a report (no text, no file). */
  removed?: boolean;

  // Client-only optimistic delivery state. Server messages default to `sent`.
  deliveryStatus?: ChatMessageDeliveryStatus;
  retry?: () => void;
  uiKey?: string;
  playbackUrl?: string;
  imageUrl?: string;
  imageLoadError?: boolean;
  imageLoadRetries?: number;
}
