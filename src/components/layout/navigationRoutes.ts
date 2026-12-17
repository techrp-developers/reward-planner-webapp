export function isRouteActive(pathname: string, basePath: string): boolean {
  if (basePath === '/') return pathname === '/';
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

export function getModuleIndexFromPath(pathname: string): number {
  if (isRouteActive(pathname, '/')) return 0;
  if (
    isRouteActive(pathname, '/services') ||
    isRouteActive(pathname, '/insurance') ||
    isRouteActive(pathname, '/tax')
  ) return 1;
  if (
    isRouteActive(pathname, '/store') ||
    isRouteActive(pathname, '/deals') ||
    isRouteActive(pathname, '/product')
  ) return 2;
  if (isRouteActive(pathname, '/bbps')) return 3;
  if (isRouteActive(pathname, '/bus')) return 4;
  return -1;
}
