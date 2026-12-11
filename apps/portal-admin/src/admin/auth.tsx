"use client";

/**
 * Who is signed in to the admin portal (GET /v1/auth/me on the portal_admin session). Pages read
 * roles and permissions from here to hide what the user cannot open; the API enforces the same
 * permissions on every call.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Me } from "@nmh/contracts";
import { api, PH, unwrap } from "./api";

interface AuthState {
  me: Me | null | undefined; // undefined: still loading
  perms: ReadonlySet<string>;
  reload: () => Promise<Me | null>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const reload = useCallback(async () => {
    try {
      const m = await unwrap<Me>(api.GET("/v1/auth/me", { params: { header: PH } }));
      setMe(m);
      return m;
    } catch {
      setMe(null);
      return null;
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  const signOut = useCallback(async () => {
    await api.POST("/v1/auth/logout", { params: { header: PH } }).catch(() => undefined);
    setMe(null);
  }, []);
  const perms = useMemo(() => new Set<string>(me?.permissions ?? []), [me]);
  return <Ctx.Provider value={{ me, perms, reload, signOut }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
