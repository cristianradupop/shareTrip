/** Login link that returns to the home page with the "organize a trip" modal open. */
export const NEW_TRIP_LOGIN_HREF = "/login?next=%2F%3Fnew%3D1";

/** Login link of the hero "Join a trip" button: returns to the trip list on the home page. */
export const JOIN_TRIP_LOGIN_HREF = "/login?next=%2F%23trips";

/** Home URL with `new=1` set or removed, keeping the other query params. */
export function homeNewTripUrl(search: string, open: boolean): string {
  const params = new URLSearchParams(search);
  if (open) params.set("new", "1");
  else params.delete("new");
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export function isNewTripOpen(params: { get(name: string): string | null }): boolean {
  return params.get("new") === "1";
}
