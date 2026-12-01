// Route inventory of an Express 5 router, for comparing what is mounted with
// what is documented (tests/security/route-inventory.test.ts).
import type { Router } from 'express';

/** The parts of an Express 5 (router 2.x) layer this walk reads. */
interface StackLayer {
  rawPath?: unknown;
  route?: { path: unknown; methods: Record<string, boolean> };
  handle: { stack?: StackLayer[] };
}

/** `:id` → `{id}`, the OpenAPI path template syntax. */
function toTemplate(path: string): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

/**
 * Every `METHOD /path` registered on `router` and its nested routers
 * (`router.use(subRouter)`), in registration order, with OpenAPI-style
 * parameters. `_all` (router.all) is skipped; HEAD is implicit for GET.
 */
export function listApiRoutes(router: Router, prefix = ''): string[] {
  const routes: string[] = [];
  for (const layer of router.stack as unknown as StackLayer[]) {
    if (layer.route !== undefined) {
      if (typeof layer.route.path !== 'string') throw new Error('route inventory: non-string route path');
      const path = toTemplate(prefix + layer.route.path);
      for (const method of Object.keys(layer.route.methods)) {
        if (method !== '_all') routes.push(`${method.toUpperCase()} ${path}`);
      }
    } else if (Array.isArray(layer.handle.stack)) {
      if (typeof layer.rawPath !== 'string') throw new Error('route inventory: non-string mount path');
      const mount = layer.rawPath === '/' ? '' : layer.rawPath;
      routes.push(...listApiRoutes(layer.handle as unknown as Router, prefix + mount));
    }
  }
  return routes;
}

/** Layers of `router` that are nested routers (a `stack` of their own). */
export function nestedRouterLayers(router: Router): { rawPath: unknown }[] {
  return (router.stack as unknown as StackLayer[])
    .filter((layer) => layer.route === undefined && Array.isArray(layer.handle.stack))
    .map((layer) => ({ rawPath: layer.rawPath }));
}
