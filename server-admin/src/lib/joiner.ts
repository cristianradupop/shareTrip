import type { JoinerRequest, SessionUser } from "server-app/shared";

export const PROFILE_FIELDS_TOTAL = 6;
export const QUICK_GUIDE_STORAGE_KEY = "tt_joiner_guide_dismissed";

type ProfileInput = Pick<SessionUser, "firstName" | "lastName" | "image" | "phone" | "address" | "gender">;

function filled(v: string | null | undefined): boolean {
  return typeof v === "string" && v.trim().length > 0;
}

export function profileStrength(u: ProfileInput) {
  const count = [u.firstName, u.lastName, u.image, u.phone, u.address, u.gender].filter(filled).length;
  return {
    percent: Math.round((count / PROFILE_FIELDS_TOTAL) * 100),
    filled: count,
    total: PROFILE_FIELDS_TOTAL as 6,
    complete: count === PROFILE_FIELDS_TOTAL,
  };
}

export function quickGuideState(input: {
  profileComplete: boolean;
  hasRequested: boolean;
  hasChatted?: boolean;
  dismissed: boolean;
}): { steps: { id: "profile" | "request" | "chat"; done: boolean }[]; visible: boolean } {
  const { profileComplete, hasRequested, hasChatted = false, dismissed } = input;
  return {
    steps: [
      { id: "profile", done: profileComplete },
      { id: "request", done: hasRequested },
      { id: "chat", done: hasChatted },
    ],
    visible: !dismissed && !(profileComplete && hasRequested && hasChatted),
  };
}

export function badgeLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

export function canCancelRequest(status: JoinerRequest["status"]): boolean {
  return status === "pending";
}
