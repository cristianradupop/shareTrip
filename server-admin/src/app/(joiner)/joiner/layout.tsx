import { JoinerShell } from "@/components/joiner/joiner-nav";
import { profileStrength } from "@/lib/joiner";
import { apiGet } from "@/lib/api";
import { requireUser } from "@/lib/session";
import type { UnreadResponse } from "server-app/shared";

export default async function JoinerLayout({ children }: LayoutProps<"/joiner">) {
  const user = await requireUser();
  const { percent, complete } = profileStrength(user);
  // The badge is optional: a failing unread call must not break the joiner pages.
  const unreadMessages = await apiGet<UnreadResponse>("/api/conversations/unread")
    .then((r) => r.unreadTotal)
    .catch(() => 0);
  return (
    <JoinerShell
      user={{ name: user.name, firstName: user.firstName, username: user.username, image: user.image }}
      profile={{ percent, complete }}
      counts={{ messages: unreadMessages, notifications: 0 }}
    >
      {children}
    </JoinerShell>
  );
}
