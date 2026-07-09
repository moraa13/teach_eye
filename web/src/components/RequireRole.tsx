import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useSessionStore } from "../stores/session";
import type { Role } from "../types";

type Props = { role: Role; children: ReactNode };

/**
 * Route guard. Bounces unauthenticated visitors to the landing screen, and visitors logged in
 * under the wrong role to their own home — so /teacher/* and /student/* are role-isolated.
 */
export default function RequireRole({ role, children }: Props) {
  const auth = useSessionStore((s) => s.auth);
  const loc = useLocation();

  if (!auth) {
    const loginPath = role === "teacher" ? "/teacher/login" : "/student/login";
    return <Navigate to={loginPath} replace state={{ from: `${loc.pathname}${loc.search}` }} />;
  }
  if (auth.profile.role !== role) {
    const home = auth.profile.role === "teacher" ? "/" : "/student/cabinet";
    return <Navigate to={home} replace />;
  }
  return <>{children}</>;
}
