import { useEffect } from "react";
import { useAuth } from "../../modules/auth/AuthContext";
import {
  isPlatformAdminRouteHash,
  SUPER_ADMIN_HASH,
} from "../../shell/constants";

/**
 * Single-source platform admin route hook backed strictly by AuthProvider/get_my_access_context().
 * Zero duplicate Supabase RPCs and zero client-side email string checks.
 */
export function usePlatformAdmin(
  owner: boolean,
  clerk: boolean,
  _shop: string,
  page: number,
  setPage: (p: number) => void,
) {
  const { loading, accessContext } = useAuth();
  const platformAdminChecked = !loading;
  const isPlatformAdmin = Boolean(
    owner &&
      accessContext?.account_status === "active" &&
      accessContext?.mfa_verified &&
      accessContext?.is_super_admin,
  );

  useEffect(() => {
    if (!platformAdminChecked) return;
    if (isPlatformAdminRouteHash(window.location.hash)) {
      if (isPlatformAdmin && window.location.hash !== SUPER_ADMIN_HASH) {
        window.history.replaceState(null, "", SUPER_ADMIN_HASH);
      }
      setPage(17);
    } else if (page === 17 && !isPlatformAdmin) {
      setPage(clerk ? 2 : 0);
    }
  }, [clerk, isPlatformAdmin, page, platformAdminChecked, setPage]);

  useEffect(() => {
    const syncPlatformAdminRoute = () => {
      if (isPlatformAdminRouteHash(window.location.hash)) {
        if (platformAdminChecked) setPage(17);
      } else if (page === 17) {
        setPage(clerk ? 2 : 0);
      }
    };
    window.addEventListener("hashchange", syncPlatformAdminRoute);
    return () => window.removeEventListener("hashchange", syncPlatformAdminRoute);
  }, [clerk, page, platformAdminChecked, setPage]);

  return { isPlatformAdmin, platformAdminChecked };
}
