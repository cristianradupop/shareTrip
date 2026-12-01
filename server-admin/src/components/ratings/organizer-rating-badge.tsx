import Link from "next/link";
import { ratingLabel } from "@/lib/rating";
import { cn } from "@/lib/utils";

/** Organizer score next to a name. With `organizerId` it links to the public organizer page. */
export function OrganizerRatingBadge({
  averageRating,
  count,
  size = "sm",
  organizerId,
  className,
}: {
  averageRating: number | null;
  count: number;
  size?: "sm" | "md";
  organizerId?: string;
  className?: string;
}) {
  const classes = cn(
    "inline-flex shrink-0 items-center whitespace-nowrap font-medium",
    size === "sm" ? "text-xs" : "text-sm",
    count === 0 ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400",
    organizerId && "hover:underline",
    className,
  );
  const label = ratingLabel({ averageRating, count });
  if (!organizerId) return <span className={classes}>{label}</span>;
  return (
    <Link href={`/organizers/${organizerId}`} prefetch={false} className={classes}>
      {label}
    </Link>
  );
}
