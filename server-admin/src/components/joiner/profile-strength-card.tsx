import { UserRound } from "lucide-react";
import Link from "next/link";

export function ProfileStrengthCard({
  percent,
  complete,
  onNavigate,
}: {
  percent: number;
  complete: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className="rounded-[1.5rem] bg-primary p-4 text-primary-foreground">
      <UserRound className="mb-3 size-6" />
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-semibold">Profile strength</p>
        <p className="text-sm font-semibold">{percent}%</p>
      </div>
      <div
        role="progressbar"
        aria-label="Profile strength"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-2 h-2 overflow-hidden rounded-full bg-primary-foreground/25"
      >
        <div className="h-full rounded-full bg-primary-foreground" style={{ width: `${percent}%` }} />
      </div>
      {complete ? (
        <p className="mt-3 text-sm font-semibold">Your profile is complete</p>
      ) : (
        <Link
          href="/joiner/profile"
          onClick={onNavigate}
          className="mt-3 inline-flex text-sm font-semibold hover:underline"
        >
          Complete profile
        </Link>
      )}
    </div>
  );
}
