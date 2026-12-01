import { safeReturnPath, type ReturnPath } from './destinations';

export function createNavigationIntents(blocked = false) {
  let destination: ReturnPath | null = null;
  let rejected = false;
  return {
    peek: () => destination,
    wasRejected: () => rejected,
    automaticCaptureAllowed: () => !blocked,
    validatedSession() { blocked = false; },
    remember(value: unknown) { destination = safeReturnPath(value); rejected = false; blocked = false; },
    reject() { destination = null; rejected = true; },
    clear() { destination = null; rejected = false; },
    endSession() { destination = null; rejected = false; blocked = true; },
  };
}
export type NavigationIntents = ReturnType<typeof createNavigationIntents>;
