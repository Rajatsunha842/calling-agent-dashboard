"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { requireLogin } from "./auth";

/** Saves the monthly plan price in rupees, so credits can also be shown as money. */
export async function savePlanPrice(formData: FormData) {
  await requireLogin();
  const raw = String(formData.get("price") ?? "").replace(/[₹,\s]/g, "");
  const price = Number(raw);
  const db = getDb();
  if (raw === "" || !Number.isFinite(price) || price <= 0) {
    db.delete(schema.appConfig).where(eqKey("plan_price_inr")).run();
  } else {
    db.insert(schema.appConfig)
      .values({ key: "plan_price_inr", value: String(price) })
      .onConflictDoUpdate({ target: schema.appConfig.key, set: { value: String(price) } })
      .run();
  }
  revalidatePath("/");
  revalidatePath("/settings");
}

const eqKey = (key: string) => eq(schema.appConfig.key, key);
