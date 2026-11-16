import { Loader2 } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";

export function FullPageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="grid min-h-[60vh] place-items-center text-muted-foreground">
      <div className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> {label}</div>
    </div>
  );
}

/** Requires a signed-in user. (Real authorization is enforced by RLS on the server.) */
export function RequireAuth() {
  const { session, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <FullPageLoader />;
  if (!session) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <Outlet />;
}

/** Requires membership in at least one business, otherwise sends the user to onboarding. */
export function RequireBusiness() {
  const { memberships, loading } = useBusiness();
  if (loading) return <FullPageLoader label="Loading your business…" />;
  if (memberships.length === 0) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

export function RequireAdmin() {
  const { profile, loading } = useAuth();
  if (loading || !profile) return <FullPageLoader />;
  if (!profile.is_platform_admin) return <Navigate to="/app" replace />;
  return <Outlet />;
}
