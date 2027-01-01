"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { setGear } from "@/lib/db/household";
import { GEAR_KEYS, isUse } from "@/lib/gear";

// Nothing here needs a token: saving twice changes nothing.

const PAGE = "/settings/gear";

/** What the form showed. It comes back from the browser, so trust none of it. */
function readWas(data: FormData): Record<string, unknown> {
  try {
    return Object(JSON.parse(String(data.get("was"))));
  } catch {
    // Not what our form sends.
    return {};
  }
}

/**
 * Writes only the answers that differ from what the form showed, so a save from
 * an old page leaves what someone else changed.
 */
export async function saveGear(data: FormData) {
  const was = readWas(data);
  const changed = GEAR_KEYS.flatMap((key) => {
    const use = data.get(key);
    const shown = was[key];
    return isUse(use) && isUse(shown) && use !== shown ? [{ key, use }] : [];
  });
  getDb().transaction((tx) => {
    for (const { key, use } of changed) setGear(tx, key, use);
  });

  revalidatePath(PAGE);
  // `at` makes each save a new address, so its message takes focus again.
  const said = new URLSearchParams({
    saved: changed.map(({ key }) => key).join(","),
    at: String(Date.now()),
  });
  redirect(`${PAGE}?${said}`, RedirectType.replace);
}
