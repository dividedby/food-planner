// The household is on US Central time; the container runs UTC.
const CENTRAL = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's date, as the database stores dates: YYYY-MM-DD. */
export const today = (now = new Date()) => CENTRAL.format(now);
