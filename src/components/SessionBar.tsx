// Who is signed in, with `logout`, at the top of every screen a signed-in user sees
// (DESIGN 8.6: `logout` on every such screen; review log F-33). Renders nothing for outsiders.
import { LogoutButton } from "@/components/LogoutButton";
import type { Viewer } from "@/lib/viewer";

export function SessionBar({ viewer }: { viewer: Viewer }) {
  if (!viewer.userId) return null;
  return (
    <p className="actions">
      {viewer.profile
        ? `${viewer.profile.display_name}(${viewer.profile.role === "setter" ? "출제자" : "응시자"})로 로그인했습니다.`
        : "로그인했습니다. 아직 역할을 정하지 않았습니다."}{" "}
      <LogoutButton />
    </p>
  );
}
