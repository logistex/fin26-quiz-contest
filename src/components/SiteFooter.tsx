// Footer on every screen: build-sha and submitter (notice 2.6.9, PRD R-58).
const SUBMITTER = "9999 신해웅";

export function SiteFooter() {
  const sha = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? "";
  return (
    <footer className="site-footer">
      <span>커밋 <span data-testid="build-sha">{sha ? sha.slice(0, 7) : "local"}</span></span>
      <span data-testid="submitter">{SUBMITTER}</span>
    </footer>
  );
}
