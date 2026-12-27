# Opaque session tokens stored in the database, not JWT

Workers authenticate with an opaque random session token, not a JWT. Login creates a row in the `sessions` table that stores only the SHA-256 hash of the token. Clients send the token in the `Authorization: Bearer <token>` header. We chose this because logout must revoke a token at once. With a stateless JWT, that needs a denylist table anyway, plus a signing secret and either a new dependency or hand-written signing code. The cost is one SQLite lookup per request, which is acceptable for this API.

## Decisions

- **Token:** 32 random bytes from `node:crypto`, encoded as base64url. The plain token is returned once at login and never stored.
- **Transport:** `Authorization: Bearer` header only. No cookies, because there is no browser frontend. This also means no CSRF protection is needed.
- **Lifetime:** fixed, counted from login, with no sliding extension. The default is 12 hours (one shift); `SESSION_TTL_HOURS` changes it. A sliding lifetime would need a write on every request and would let a stolen token live for ever.
- **Concurrent sessions:** a worker may have any number of active sessions, for example on a scanner and a laptop.
- **Logout:** `POST /auth/logout` deletes the current session only.
- **Expired sessions:** no background job. The auth middleware rejects and deletes an expired session when it sees one. Login deletes all expired sessions of that worker.
- **Authenticated by default:** public routers (`GET /health`, `POST /auth/login`) are mounted before a global auth middleware. Everything mounted after it requires a valid session. A request without a valid session gets `401 {"error":"Unauthorized"}`, also for unknown routes, so route existence is not revealed.
- **Passwords:** hashed with `node:crypto` `scrypt` and a random salt, compared with `timingSafeEqual`. Login gives the same `401 {"error":"Invalid credentials"}` for an unknown username and a wrong password, and it computes a hash in both cases so response time does not reveal which usernames exist.

## Considered options

- **JWT (stateless):** rejected. Logout cannot revoke a token before it expires without a denylist, and it needs a secret to manage.
- **`httpOnly` cookie:** rejected for now. It only helps browser clients and brings CSRF and CORS work. Reconsider if a browser frontend appears.

## Deferred

- "Log out on all devices".
- Rate limiting of `POST /auth/login`. Until it exists, passwords can be guessed by brute force; this is a known risk.
