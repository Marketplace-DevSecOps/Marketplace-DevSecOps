// Kept independent of the native module so the session controller is portable.
export class SecureStorageError extends Error {
  readonly name = 'SecureStorageError';
  constructor() { super('Le stockage sécurisé est inaccessible.'); }
}
