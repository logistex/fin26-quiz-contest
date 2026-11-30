"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { toBlockedMessage } from "@/lib/errors";

export type RoleState = { result: string };

export async function chooseRole(_prev: RoleState, form: FormData): Promise<RoleState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_choose_role", {
    p_role: String(form.get("role") ?? ""),
    p_display_name: String(form.get("display_name") ?? ""),
  });
  if (error) return { result: toBlockedMessage(error) };
  redirect("/");
}
