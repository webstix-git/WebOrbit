import { Navigate, useLocation } from "react-router-dom";

/** Orders were renamed Projects (2026-12-11): /admin/seo_projects/orders/... opens the same page under /projects. */
export default function OldOrderLink() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={pathname.replace("/seo_projects/orders", "/seo_projects/projects") + search + hash} replace />;
}
