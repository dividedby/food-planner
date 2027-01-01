// What each form already did, so sending it twice does it once. Memory is
// enough, as there is only ever one app container (ADR 0004). An action mustn't
// wait between checking here and saving, so no other request runs in between.

import { createHash } from "node:crypto";

const REMEMBERED = 200;

/** `Done` is what's kept to answer the second send with. */
export function sendOnce<Done>() {
  const sent = new Map<string, Done>();
  return {
    /** The form's own token with what it says: an edited resend isn't a repeat. */
    key(data: FormData, says: unknown) {
      const token = data.get("token");
      if (typeof token !== "string" || !token) return null;
      return createHash("sha256")
        .update(JSON.stringify([token, says]))
        .digest("base64");
    },
    get: (key: string | null) => (key ? sent.get(key) : undefined),
    remember(key: string | null, done: Done) {
      if (!key) return;
      sent.set(key, done);
      if (sent.size > REMEMBERED) sent.delete(sent.keys().next().value!);
    },
    /** For what's gone, so its form can't lead back to it. */
    forget(done: Done) {
      for (const [key, one] of sent) if (one === done) sent.delete(key);
    },
  };
}
