"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Check, Loader2, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { Button } from "@nmh/ui/components/button";
import { cn } from "@nmh/ui/lib/utils";
import { track } from "@/lib/analytics";
import { ApiError, patientApi, unwrap, PH } from "@/lib/client-api";
import { rupees } from "@/lib/format";

export type Kind = "lab" | "pharmacy";
export interface CartItem {
  id: string;
  labTestId: string | null;
  packageId: string | null;
  medicineId: string | null;
  qty: number;
  name: string;
  nameTe: string;
  unitPricePaise: number;
  gstPaise: number;
  rxRequired: boolean;
  available: boolean;
}
export interface Cart {
  id: string | null;
  kind: Kind;
  items: CartItem[];
  totalPaise: number;
  rxRequired: boolean;
}
type Ref = { labTestId?: string; packageId?: string; medicineId?: string };

/**
 * The cart lives on the SERVER (API: one cart per account, or per browser through an httpOnly
 * cookie before sign-in; it merges into the account on sign-in). This module only shares the
 * latest copy between the badge, the buttons and the cart page of one tab.
 */
const state: Record<Kind, { cart: Cart | null; loading: boolean }> = { lab: { cart: null, loading: false }, pharmacy: { cart: null, loading: false } };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

async function load(kind: Kind) {
  state[kind] = { ...state[kind], loading: true };
  emit();
  try {
    state[kind] = { cart: await unwrap<Cart>(patientApi.GET("/v1/stores/{kind}/cart", { params: { header: PH, path: { kind } } })), loading: false };
  } catch {
    state[kind] = { cart: state[kind].cart ?? { id: null, kind, items: [], totalPaise: 0, rxRequired: false }, loading: false };
  }
  emit();
}

export function useCart(kind: Kind) {
  const snap = useSyncExternalStore(
    subscribe,
    () => state[kind],
    () => state[kind],
  );
  useEffect(() => {
    if (!state[kind].cart && !state[kind].loading) void load(kind);
  }, [kind]);
  const reload = useCallback(() => load(kind), [kind]);
  const add = useCallback(
    async (ref: Ref, qty = 1) => {
      state[kind] = { cart: await unwrap<Cart>(patientApi.POST("/v1/stores/{kind}/cart/items", { params: { header: PH, path: { kind } }, body: { ...ref, qty } })), loading: false };
      emit();
    },
    [kind],
  );
  const remove = useCallback(
    async (id: string) => {
      state[kind] = { cart: await unwrap<Cart>(patientApi.DELETE("/v1/stores/{kind}/cart/items/{id}", { params: { header: PH, path: { kind, id } } })), loading: false };
      emit();
    },
    [kind],
  );
  /** One call sets the line's quantity (no remove-then-add window that could lose the line). */
  const setQty = useCallback(
    async (id: string, qty: number) => {
      state[kind] = { cart: await unwrap<Cart>(patientApi.PATCH("/v1/stores/{kind}/cart/items/{id}", { params: { header: PH, path: { kind, id } }, body: { qty } })), loading: false };
      emit();
    },
    [kind],
  );
  return { cart: snap.cart, loading: snap.loading, reload, add, remove, setQty };
}

/** Sign-out (signin.tsx) drops the cached carts, so a shared phone never shows the last account's cart. */
if (typeof window !== "undefined")
  window.addEventListener("nmh:signout", () => {
    state.lab = { cart: null, loading: false };
    state.pharmacy = { cart: null, loading: false };
    emit();
    void load("lab");
    void load("pharmacy");
  });

const has = (c: Cart | null, ref: Ref) => !!c?.items.some((i) => (ref.labTestId && i.labTestId === ref.labTestId) || (ref.packageId && i.packageId === ref.packageId) || (ref.medicineId && i.medicineId === ref.medicineId));

/** "Add to cart" with one fixed width; turns into "In cart" (text + icon, never colour alone). */
export function AddToCart({ kind, item, className, testId }: { kind: Kind; item: Ref; className?: string; testId?: string }) {
  const t = useTranslations("store");
  const { cart, add } = useCart(kind);
  const inCart = has(cart, item);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <span className="inline-flex flex-col">
      <Button
        type="button"
        variant={inCart ? "outline" : "default"}
        className={cn("h-12 w-btn text-body", className)}
        disabled={busy || (inCart && kind === "lab")}
        data-testid={testId ?? "add-to-cart"}
        aria-live="polite"
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            await add(item);
            track(kind === "lab" ? "test_order" : "pharmacy_order", { step: "add" });
          } catch (x) {
            setErr(x instanceof ApiError ? x.message : t("errUnavailable"));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : inCart ? <Check className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
        {inCart ? t("added") : t("add")}
      </Button>
      {err ? (
        <span className="mt-1 max-w-[var(--width-btn)] text-small text-red" role="alert">
          {err}
        </span>
      ) : null}
    </span>
  );
}

export function CartBadge({ kind, href }: { kind: Kind; href: string }) {
  const t = useTranslations("store");
  const { cart } = useCart(kind);
  const n = cart?.items.length ?? 0;
  return (
    <Link prefetch={false} href={href} className="inline-flex h-12 items-center gap-2 rounded-base bg-white px-4 text-body font-semibold text-navy ring-1 ring-line hover:bg-soft" data-testid="cart-badge">
      <ShoppingCart className="size-5" aria-hidden />
      <span>{t("cart")}</span>
      <span className="inline-flex size-7 items-center justify-center rounded-full bg-navy text-small text-white" aria-label={t("cartCount", { count: n })}>
        {n}
      </span>
    </Link>
  );
}

export function CartView({ kind, checkoutHref, browseHref }: { kind: Kind; checkoutHref: string; browseHref: string }) {
  const t = useTranslations("store");
  const locale = useLocale();
  const { cart, loading, remove, setQty } = useCart(kind);
  if (!cart) return <div className="d-skeleton h-40 rounded-panel bg-soft" aria-busy="true" />;
  if (!cart.items.length)
    return (
      <div className="space-y-4 rounded-panel bg-soft p-6" data-testid="cart-empty">
        <p className="text-body">{t("empty")}</p>
        <Link prefetch={false} href={browseHref} className="inline-flex h-12 items-center rounded-base bg-navy px-5 text-body font-semibold text-white">
          {kind === "lab" ? t("browse") : t("browseMeds")}
        </Link>
      </div>
    );
  return (
    <div className="space-y-6" data-testid="cart">
      <ul className="divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="cart-rows">
        {cart.items.map((i) => (
          <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_var(--width-price)_48px] items-center gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_136px_var(--width-price)_48px]" data-row data-testid="cart-row">
            <div className="min-w-0">
              <p className="truncate text-body font-semibold text-ink">{locale === "en" ? i.name : i.nameTe}</p>
              <p className="text-small text-muted-foreground">
                {rupees(i.unitPricePaise + i.gstPaise)}
                {i.rxRequired ? ` · ${t("rxRequired")}` : ""}
                {!i.available ? ` · ${t("errUnavailable")}` : ""}
              </p>
            </div>
            {kind === "pharmacy" ? (
              <div className="order-last col-span-3 flex items-center gap-1 sm:order-none sm:col-span-1" role="group" aria-label={t("qty")}>
                <button type="button" className="tap inline-flex items-center justify-center rounded-base border border-line text-navy disabled:opacity-40" disabled={loading || i.qty <= 1} onClick={() => void setQty(i.id, i.qty - 1)} aria-label={`${t("qty")} -1`}>
                  <Minus className="size-4" aria-hidden />
                </button>
                <span className="w-8 text-center text-body font-semibold tabular-nums">{i.qty}</span>
                <button type="button" className="tap inline-flex items-center justify-center rounded-base border border-line text-navy disabled:opacity-40" disabled={loading || i.qty >= 100} onClick={() => void setQty(i.id, i.qty + 1)} aria-label={`${t("qty")} +1`}>
                  <Plus className="size-4" aria-hidden />
                </button>
              </div>
            ) : (
              <span className="hidden sm:block" />
            )}
            <p className="text-right text-body font-semibold tabular-nums text-ink">{rupees(i.qty * (i.unitPricePaise + i.gstPaise))}</p>
            <button type="button" onClick={() => void remove(i.id)} className="tap inline-flex items-center justify-center rounded-base text-muted-foreground hover:bg-soft hover:text-red" aria-label={`${t("remove")}: ${locale === "en" ? i.name : i.nameTe}`} data-testid="cart-remove">
              <Trash2 className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel bg-soft px-5 py-4">
        <p className="text-h3 font-bold text-ink">
          {t("total")}: <span className="tabular-nums text-navy" data-testid="cart-total">{rupees(cart.totalPaise)}</span>
        </p>
        <Link prefetch={false} href={checkoutHref} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center rounded-base bg-navy px-5 text-body font-semibold text-white hover:bg-navy-deep" data-testid="go-checkout">
          {t("checkout")}
        </Link>
      </div>
    </div>
  );
}
