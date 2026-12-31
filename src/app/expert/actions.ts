"use server";

import { revalidatePath } from "next/cache";

/** Shows a new review on every page, also those you visited before. A route can't do that. */
export async function showNewReview(): Promise<void> {
  revalidatePath("/", "layout");
}
