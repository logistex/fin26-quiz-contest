"use client";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton() {
  const router = useRouter();
  async function onLogout() {
    await createClient().auth.signOut();
    router.refresh();
  }
  return (
    <button data-testid="logout" type="button" onClick={onLogout} className="btn">
      로그아웃
    </button>
  );
}
