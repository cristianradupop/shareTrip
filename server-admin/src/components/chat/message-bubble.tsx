import { useTranslations } from "next-intl";
import type { ChatMessage } from "server-app/shared";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ChatTime } from "@/components/chat/chat-time";
import { VerifiedBadge } from "@/components/verified-badge";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PersonAvatar({ name, image, size = "default" }: { name: string; image: string | null; size?: "default" | "sm" | "lg" }) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return (
    <Avatar size={size}>
      {image ? <AvatarImage src={image} alt={name} /> : null}
      <AvatarFallback>{initials(first, rest[rest.length - 1] ?? "")}</AvatarFallback>
    </Avatar>
  );
}

export function MessageBubble({ message, mine, showBadge = false }: { message: ChatMessage; mine: boolean; showBadge?: boolean }) {
  const t = useTranslations("chat.bubble");
  return (
    <li className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
      <PersonAvatar name={message.senderName} image={message.senderImage} size="sm" />
      <div className={cn("flex max-w-[80%] flex-col gap-1", mine && "items-end")}>
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{mine ? t("you") : message.senderName}</span>
          {showBadge ? <VerifiedBadge verified={message.senderVerified} className="ml-1.5 align-middle" /> : null} · <ChatTime iso={message.createdAt} />
        </p>
        <p
          className={cn(
            "rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap",
            mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted",
          )}
        >
          {message.body}
        </p>
      </div>
    </li>
  );
}
