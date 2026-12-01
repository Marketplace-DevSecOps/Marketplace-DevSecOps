import { getSessionRuntime } from './sessionRuntime';
export { createServices } from './serviceFactory';
export type { ApiServices } from './serviceFactory';

export function getApiServices() { return getSessionRuntime().services; }
