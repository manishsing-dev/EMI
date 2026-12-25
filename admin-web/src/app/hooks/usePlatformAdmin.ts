import { useEffect, useState } from "react";
import { connect as connectHosted } from "../../shared/lib/hosted";
import {
  isPlatformAdminRouteHash,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_HASH,
} from "../../shell/constants";

export function usePlatformAdmin(
  owner: boolean,
  clerk: boolean,
  shop: string,
  page: number,
  setPage: (p: number) => void,
) {
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [platformAdminChecked, setPlatformAdminChecked] = useState(false);

  useEffect(() => {
    setIsPlatformAdmin(false);
    setPlatformAdminChecked(false);
    const sb = connectHosted();
    if (!sb || !owner) {
      setPlatformAdminChecked(true);
      return;
    }
    let active = true;
    void Promise.all([sb.auth.getUser(), sb.rpc("is_platform_admin")]).then(
      ([userRes, rpcRes]) => {
        if (!active) return;
        const email = userRes.data.user?.email?.trim().toLowerCase() ?? "";
        const allowedEmail = email === SUPER_ADMIN_EMAIL;
        setIsPlatformAdmin(allowedEmail && !rpcRes.error && rpcRes.data === true);
        setPlatformAdminChecked(true);
      },
      () => {
        if (!active) return;
        setIsPlatformAdmin(false);
        setPlatformAdminChecked(true);
      },
    );
    return () => {
      active = false;
    };
  }, [owner, shop]);

  useEffect(() => {
    if (!platformAdminChecked) return;
    if (isPlatformAdminRouteHash(window.location.hash)) {
      if (isPlatformAdmin) {
        if (window.location.hash !== SUPER_ADMIN_HASH) {
          window.history.replaceState(null, "", SUPER_ADMIN_HASH);
        }
        setPage(17);
      } else {
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
        setPage(clerk ? 2 : 0);
      }
    } else if (page === 17 && !isPlatformAdmin) {
      setPage(clerk ? 2 : 0);
    }
  }, [clerk, isPlatformAdmin, page, platformAdminChecked, setPage]);

  useEffect(() => {
    const syncPlatformAdminRoute = () => {
      if (isPlatformAdminRouteHash(window.location.hash)) {
        if (platformAdminChecked && isPlatformAdmin) setPage(17);
      } else if (page === 17) {
        setPage(clerk ? 2 : 0);
      }
    };
    window.addEventListener("hashchange", syncPlatformAdminRoute);
    return () => window.removeEventListener("hashchange", syncPlatformAdminRoute);
  }, [clerk, isPlatformAdmin, page, platformAdminChecked, setPage]);

  return { isPlatformAdmin, platformAdminChecked };
}
