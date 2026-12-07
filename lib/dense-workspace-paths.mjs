const DENSE_WORKSPACE_ROUTES = [
  "/futures",
  "/trading",
  "/flow",
  "/markets",
  "/strategies",
  "/nightwatch",
];

export function isDenseWorkspacePath(pathname) {
  return DENSE_WORKSPACE_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}
