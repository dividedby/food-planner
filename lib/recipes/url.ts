// Query parameters that say how someone got to a page, not which page it is.
const TRACKING =
  /^(utm_.*|mc_[ce]id|fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|twclid|ttclid|igshid|srsltid|_ga|_gl)$/i;

/**
 * What two web addresses of the same recipe have in common. Only for comparing:
 * the saved address stays as typed.
 */
export function addressKey(address: string): string {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return address;
  }
  const query = new URLSearchParams(
    [...url.searchParams].filter(([name]) => !TRACKING.test(name)),
  );
  query.sort();
  const host = url.host.replace(/^www\./, "");
  return `${host}${url.pathname.replace(/\/+$/, "")}?${query}`;
}
