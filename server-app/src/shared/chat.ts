// Trip chat contract shared by server-app and server-admin. Types, consts and zod schemas only.
import { z } from "zod";

export const CHAT_MESSAGE_MAX = 2000;
export const CHAT_POLL_MS = 5000;
export const INBOX_POLL_MS = 15000;
export const CHAT_PAGE_SIZE = 100;

const body = z.string().trim().min(1).max(CHAT_MESSAGE_MAX);

export const chatMessageInputSchema = z.object({ body });

export const directStartSchema = z.object({
  tripId: z.uuid(),
  joinerId: z.string().min(1).optional(),
  body,
});

export type ConversationKind = "group" | "direct";

export type ChatPerson = {
  userId: string;
  name: string;
  image: string | null;
  verified: boolean;
  role: "organizer" | "joiner";
};

export type ConversationHeader = {
  tripId: string;
  destinationCity: string;
  destinationCountry: string;
  departureDate: string;
  returnDate: string | null;
  photoUrl: string | null;
  tripStatus: "active" | "full" | "cancelled";
  participants: number;
  kind: ConversationKind;
  counterpart: ChatPerson | null;
  canPost: boolean;
};

export type ConversationSummary = ConversationHeader & {
  id: string;
  lastMessage: { body: string; senderName: string; createdAt: string } | null;
  lastActivityAt: string;
  unread: number;
};

export type ConversationDetail = ConversationHeader & {
  id: string;
  crew: ChatPerson[];
};

export type ChatMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderImage: string | null;
  senderVerified: boolean;
  body: string;
  createdAt: string;
};

export type InboxResponse = { conversations: ConversationSummary[]; unreadTotal: number };
export type UnreadResponse = { unreadTotal: number; hasSent: boolean };
export type MessagesResponse = { messages: ChatMessage[]; hasMore: boolean };
export type DirectLookupResponse = { conversationId: string | null; header: ConversationHeader };
export type PostMessageResponse = { conversationId: string; message: ChatMessage };
