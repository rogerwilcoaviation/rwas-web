'use client';

/*
 * CartFloater
 *
 * Fixed-position broadsheet-styled link to /cart with a live "(N)" count
 * fetched from /api/cart.
 *
 * Only floats when the shopper has at least one item in the cart and is not
 * already on /cart, docked beside the bottom-right assistant trigger so it
 * never covers left-aligned page copy. An always-available Cart link lives in
 * the top Dateline bar.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

const CART_STORAGE_KEY = 'rwas-shopify-cart-id';
export const CART_UPDATED_EVENT = 'rwas-cart-updated';

export default function CartFloater() {
  const pathname = usePathname();
  const [count, setCount] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const cartId = window.localStorage.getItem(CART_STORAGE_KEY);
      if (!cartId) {
        setCount(0);
        return;
      }
      const response = await fetch(
        `/api/cart?cartId=${encodeURIComponent(cartId)}`,
        { headers: { Accept: 'application/json' } },
      );
      if (!response.ok) {
        if (response.status === 400 || response.status === 404) {
          window.localStorage.removeItem(CART_STORAGE_KEY);
        }
        setCount(0);
        return;
      }
      const payload = await response.json();
      setCount(payload.cart?.totalQuantity ?? 0);
    } catch {
      setCount(0);
    }
  }, []);

  useEffect(() => {
    refresh();

    const onUpdated = () => refresh();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === CART_STORAGE_KEY) refresh();
    };

    window.addEventListener(CART_UPDATED_EVENT, onUpdated);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener(CART_UPDATED_EVENT, onUpdated);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  if (!count || count <= 0 || pathname === '/cart') {
    return null;
  }

  const label = `Cart (${count})`;
  const ariaLabel = `Shopping cart, ${count} item${count === 1 ? '' : 's'}`;

  return (
    <Link href="/cart" className="rwas-cart-floater" aria-label={ariaLabel}>
      {label}
    </Link>
  );
}
