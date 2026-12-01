// Socket.IO event names of the Events table in docs/backend/realtime-contract.md.
// Kept inside backend/ so the runtime checks of route-inventory.test.ts also run
// in the CI container, which is built from ./backend and has no docs/ tree.
// route-inventory.test.ts checks this list against the contract when docs/ is present.
export const CLIENT_TO_SERVER_EVENTS = ['conversation:join', 'conversation:leave', 'message:send'] as const;
export const SERVER_TO_CLIENT_EVENTS = ['message:created'] as const;
