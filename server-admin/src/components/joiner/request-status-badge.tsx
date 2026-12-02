import { useTranslations } from "next-intl";
import type { JoinerRequest } from "server-app/shared";

const statusStyles: Record<JoinerRequest["status"], string> = {
  pending: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  approved: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  declined: "bg-destructive/10 text-destructive",
};

export function RequestStatusBadge({ status }: { status: JoinerRequest["status"] }) {
  const t = useTranslations("joiner.status.request");
  return (
    <span className={`w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[status]}`}>
      {t(status)}
    </span>
  );
}
