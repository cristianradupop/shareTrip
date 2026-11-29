import Link from "next/link";
import { RESET_LINK_INVALID } from "server-app/shared";

export function InvalidResetLink() {
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
        {RESET_LINK_INVALID}
      </p>
      <Link href="/forgot-password" className="block text-center text-sm font-medium text-primary hover:underline">
        Request a new link
      </Link>
    </div>
  );
}
