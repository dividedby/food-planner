"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { setHousehold } from "@/lib/db/household";

// A save sent again or from an old page is fine: the last one wins.

const PAGE = "/settings/dinner-time";
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Save, or "No set time". */
export async function saveDinnerTime(data: FormData) {
  const time = String(data.get("time"));
  const clear = data.get("clear") !== null;
  const good = clear || TIME.test(time);
  if (good) setHousehold(getDb(), { dinnerTime: clear ? null : time });

  revalidatePath(PAGE);
  // The Week and the nights say when to start by it.
  revalidatePath("/plan", "layout");
  // `at` makes each save a new address, so its message takes focus again.
  const said = new URLSearchParams({
    saved: good ? "yes" : "no",
    at: String(Date.now()),
  });
  redirect(`${PAGE}?${said}`, RedirectType.replace);
}
