// Which module the employee opened My Profile from, so My Orders can open that module's orders.
//
// The module is captured once, from the page where the account menu's Profile link is clicked,
// and carried in that Profile history entry's React Router state. It is never read from the
// Profile URL, never stored globally, and a direct visit to /profile has no state (default).
// Refresh, Back and Forward keep each history entry's own state.

export type ProfileModule = 'products' | 'services' | 'payments' | 'default';

const modulePaths: [ProfileModule, string[]][] = [
  ['products', ['/store', '/deals', '/product', '/cart', '/checkout', '/navratri', '/orders/shopping']],
  ['services', ['/services', '/insurance']],
  ['payments', ['/bbps', '/orders/bbps']],
];

const within = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function moduleForPath(pathname: string): ProfileModule {
  const path = pathname.replace(/\/+$/, '') || '/';
  return modulePaths.find(([, prefixes]) => prefixes.some((prefix) => within(path, prefix)))?.[0] ?? 'default';
}

export type ProfileLinkState = { profileModule: ProfileModule };

export const profileLinkState = (pathname: string): ProfileLinkState => ({ profileModule: moduleForPath(pathname) });

export function readProfileModule(state: unknown): ProfileModule {
  const value = (state as Partial<ProfileLinkState> | null)?.profileModule;
  return value === 'products' || value === 'services' || value === 'payments' ? value : 'default';
}

export const ordersDestination: Record<ProfileModule, string> = {
  products: '/orders/shopping',
  services: '/services/orders',
  payments: '/orders/bbps',
  default: '/orders',
};
