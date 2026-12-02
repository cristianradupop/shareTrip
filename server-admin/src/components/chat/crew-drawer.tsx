import { ChevronDown, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ChatPerson } from "server-app/shared";
import { PersonAvatar } from "@/components/chat/message-bubble";
import { Badge } from "@/components/ui/badge";
import { VerifiedBadge } from "@/components/verified-badge";

/** Collapsible list of the people in a group chat, with an Organizer / Joiner label each. */
export function CrewDrawer({ crew }: { crew: ChatPerson[] }) {
  const t = useTranslations("chat.crew");
  return (
    <details className="group border-b bg-muted/30 px-4 py-2 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-medium" data-track="chat-crew-toggle">
        <Users className="size-4 text-primary" />
        {t("title", { count: crew.length })}
        <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="mt-3 grid gap-2 pb-1 sm:grid-cols-2">
        {crew.map((person) => (
          <li key={person.userId} className="flex items-center gap-2">
            <PersonAvatar name={person.name} image={person.image} size="sm" />
            <span className="min-w-0 flex-1 truncate">{person.name}</span>
            <VerifiedBadge verified={person.verified} />
            <Badge variant={person.role === "organizer" ? "default" : "secondary"}>{person.role === "organizer" ? t("organizer") : t("joiner")}</Badge>
          </li>
        ))}
      </ul>
    </details>
  );
}
