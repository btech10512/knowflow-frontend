# KnowFlow AI – Frontend

React 18 + TypeScript + Vite + Tailwind v4 + TanStack Query.

```
npm install
npm run dev      # http://localhost:5173  (proxies /api -> backend, no CORS issues)
npm run build    # production build in dist/  (calls VITE_API_URL directly)
```

Backend URL: `VITE_API_URL` (default https://knowflow-l88s.onrender.com).

## Auth: access + refresh tokens
The client is ready for this contract, which the backend must implement:

- `POST /auth/login` and `POST /auth/register`-then-login return `{ access_token, refresh_token, token_type }`
- `POST /auth/refresh` body `{ "refresh_token": "..." }` returns a new `{ access_token, refresh_token? }`

Behaviour: access token refreshed proactively (<60s to JWT `exp`) and reactively on any 401
(single-flight, request retried once). Only a definitive 401/403/422 from `/auth/refresh` logs the user out;
network errors / cold starts keep the session. Without a `refresh_token` it degrades to access-token-only.

## Upload → auto-ingest
`POST /documents/upload` then immediately `POST /documents/{id}/ingest`. Progress is shown in a global tray
(persists across pages) with retry on either step.
