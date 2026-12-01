import "server-only";
import { cache } from "react";
import type { UnreadResponse } from "server-app/shared";
import { apiGet } from "@/lib/api";

// One unread lookup per request: the shell layout and the dashboard page share it.
export const getUnread = cache(() => apiGet<UnreadResponse>("/api/conversations/unread"));
