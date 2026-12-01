const SAFE_IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

// Tenant and user IDs: letters, digits, "_" and "-" only, so comma-joined or oversized values are rejected.
function isSafeIdentifier(value: unknown): value is string {
  return typeof value === 'string' && SAFE_IDENTIFIER_PATTERN.test(value);
}

// Stricter than Types.ObjectId.isValid, which also accepts any 12-character string.
function isObjectIdString(value: unknown): value is string {
  return typeof value === 'string' && OBJECT_ID_PATTERN.test(value);
}

export { isObjectIdString, isSafeIdentifier };
