import { JoinerShell } from "@/components/joiner/joiner-nav";
import { profileStrength } from "@/lib/joiner";
import { requireUser } from "@/lib/session";

export default async function JoinerLayout({ children }: LayoutProps<"/joiner">) {
  const user = await requireUser();
  const { percent, complete } = profileStrength(user);
  return (
    <JoinerShell
      user={{ name: user.name, firstName: user.firstName, username: user.username, image: user.image }}
      profile={{ percent, complete }}
    >
      {children}
    </JoinerShell>
  );
}
