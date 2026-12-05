# Trello API

Node.js and Express API for the [Trello Client](https://github.com/hwink09/trello-client). It provides account verification and cookie-based sessions, member-only boards, column and card editing, image uploads, and real-time board invitations.

## Local development

Use Node.js 24.x and a disposable transaction-capable MongoDB deployment, such as a local replica set. Express 5 serves REST, the MongoDB 7 driver handles persistence, and Socket.IO 4 shares the HTTP server. Joi validates inputs, bcryptjs hashes passwords, and provider modules wrap Gmail and Cloudinary.

```sh
npm ci
cp .env.example .env
npm run dev
```

In PowerShell, use `Copy-Item .env.example .env`. Fill in the database, origin, signing keys and any disposable provider credentials before starting. `npm run dev` selects `BUILD_MODE=dev` and the local host and port. Check `GET http://localhost:8017/v1/status`, then start the companion client at the frontend origin in `WEBSITE_DOMAIN_DEV`.

## Architecture

```mermaid
flowchart LR
    Client[React client] -->|Credentialed REST| Routes[Express routes and middleware]
    Routes --> Controllers --> Services --> Models --> MongoDB
    Services --> Providers[Gmail and Cloudinary]
    Controllers --> Socket[Socket.IO recipient room]
    Socket --> Client
```

| Path | Responsibility |
| --- | --- |
| `src/server.js`, `src/config/` | HTTP and Socket.IO startup, database connection, CORS, and environment settings |
| `src/routes/v1/`, `src/middlewares/`, `src/validations/` | Routes, authorization, multipart handling, Joi validation, and consistent errors |
| `src/controllers/`, `src/services/`, `src/models/` | HTTP response mapping, business rules, transaction boundaries, and MongoDB queries |
| `src/providers/`, `src/sockets/` | External services, JWT signing and verification, and authenticated invitation rooms |
| `tests/unit/`, `tests/integration/` | Vitest suites with disposable data and provider or database doubles |

## Configuration

Start from [`.env.example`](.env.example). Keep `.env` and environment-specific files local and use separate values per environment.

| Variables | Purpose |
| --- | --- |
| `MONGODB_URI`, `DATABASE_NAME` | Disposable database locally and a transaction-capable database at deployment |
| `LOCAL_DEV_APP_HOST`, `LOCAL_DEV_APP_PORT`, `PORT` | Local bind settings for `npm run dev` and the production port for `npm start` |
| `WEBSITE_DOMAIN_DEV`, `WEBSITE_DOMAIN_PRODUCTION` | Exactly one frontend origin per mode, including scheme and port. Production verification links require HTTPS. |
| `ACCESS_TOKEN_SECRET_SIGNATURE`, `REFRESH_TOKEN_SECRET_SIGNATURE` | Separate, high-entropy signing keys. Keep both server-side. |
| `ACCESS_TOKEN_LIFE`, `REFRESH_TOKEN_LIFE` | JWT lifetimes. The example uses one hour and 14 days. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `EMAIL_USER`, `EMAIL_NAME` | Gmail OAuth credentials, authorized sender and sender display name |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary image upload configuration |
| `AUTHOR` | Optional startup log label |

Enable Gmail API for the OAuth project and use a sender authorized for `https://www.googleapis.com/auth/gmail.send`. Verify the grant is usable for the account and consent-screen mode you intend to run. External OAuth apps in Testing can issue refresh tokens that expire after seven days. [Gmail OAuth configuration](https://developers.google.com/workspace/gmail/api/auth/web-server) · [Google token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)

## API

All routes below use `/v1`. Protected routes read the `accessToken` cookie. Board permissions are checked server-side, including for a board with the stored `public` type.

| Method and path | Request and result |
| --- | --- |
| `GET /status` | Health probe. Returns `200` when routes are available. |
| `POST /users/register` | `email`, `password`. `201` after provider acceptance, `409` for a duplicate. A created account with failed delivery returns `502` and `VERIFICATION_EMAIL_SEND_FAILED`. |
| `POST /users/login` | `email`, `password`. `200` sets cookies. Invalid credentials share a generic `406`. Valid inactive credentials get `ACCOUNT_VERIFICATION_REQUIRED`. |
| `POST /users/resend-verification` | `email`. Generic `202` across account and delivery outcomes. |
| `PUT /users/verify` | `email`, `token`. `200` activates the account. Invalid or expired links can return `406` with `VERIFICATION_TOKEN_INVALID`. |
| `GET /users/me`, `GET /users/refresh_token`, `DELETE /users/logout` | Read current profile, issue a new access token using the refresh cookie (`204`), or clear the browser's session cookies. |
| `PUT /users/update` | `displayName`, `current_password` plus `new_password`, or multipart `avatar`. |
| `GET /boards` | Optional `page` (default 1), `itemsPerPage` (default 12, max 100) and literal title filter `q[title]`. For example, `?q%5Btitle%5D=Team&itemsPerPage=5&page=2`. Returns `boards` and `totalBoards`, ordered by title and then ID. |
| `POST /boards`, `GET /boards/:id`, `PUT /boards/:id` | Create, read and update an accessible board. Column reorders provide `columnOrderIds`. Only owners can change visibility. |
| `POST /columns`, `PUT /columns/:id`, `DELETE /columns/:id` | Create, update or delete a column. Card reorders provide `cardOrderIds`. Deleting a column removes its cards. |
| `POST /cards`, `PUT /cards/:id`, `DELETE /cards/:id` | Create, update or delete a card. Update one of title, description, `commentToAdd`, `incomingMemberInfo`, or multipart `cardCover`. |
| `PUT /boards/supports/moving_card` | `currentCardId`, `prevColumnId`, `prevCardOrderIds`, `nextColumnId`, `nextCardOrderIds`. Both orders contain real card IDs and reflect membership after the move. |
| `POST /invitations/board`, `GET /invitations`, `PUT /invitations/board/:id` | Create an invitation with `inviteeEmail` and `boardId`, list the authenticated recipient's invitations, or reply with `status` of `ACCEPTED` or `REJECTED`. |

Errors return `statusCode` and `message`, with a stable `code` for selected cases. Validation errors return `422`. Stale membership during an order change can return `409`. Access failures often return `404` to avoid revealing inaccessible resources. Server failures use a generic `500` message.

### Authentication and recovery

- Both cookies are HttpOnly. Access uses `/` and refresh uses `/v1/users`. HTTP development uses `SameSite=Lax`; HTTPS development and production use `Secure` and `SameSite=None`. Access-token expiry returns `410`. Missing or invalid access credentials return `401`. An invalid refresh returns `403` and clears the cookies.
- New passwords are limited to 72 UTF-8 bytes and use the existing letter, number and minimum-length rules. Login and current-password comparisons retain compatibility with older accounts.
- Separate login, registration and resend limits are 30, 10 and 30 requests per 15 minutes per IP per instance. `429` responses expose `Retry-After` to the configured frontend origin. The API currently uses the connection IP; a reverse proxy may cause users to share a budget.
- Verification links retain `/account/verification?token=…&email=…`. The API stores the token hash and 24-hour expiry before delivery. A resend stores its candidate before calling Gmail, and an earlier unexpired link stays usable if delivery or promotion is uncertain. Successful activation consumes all links. The account cooldown is 60 seconds with up to five resend attempts per rolling hour.

### Board invitations

The first successful create returns `201` and emits `BE_USER_INVITED_TO_BOARD` to the authenticated recipient's `user:<id>` room. Repeating a pending invite returns the same row with `200` and sends no second event. Reconcile by invitation `_id` with `GET /v1/invitations` after reconnecting. Polling and WebSocket use the same origin policy. Socket authentication comes from the access cookie, and the connection expires with that JWT.

### Uploads

Send JPEG or PNG in the `avatar` or `cardCover` multipart field, up to 10 MiB. `413` means the file exceeded the limit; `422` covers unsupported or invalid content. The API checks access before buffering a card cover. Provider failure leaves the current URL intact. Generic attachments are outside the supported workflows.

```sh
curl -X PUT http://localhost:8017/v1/users/update \
  -b local-session-cookies.txt \
  -F 'avatar=@fixture.jpg;type=image/jpeg'
```

Use a disposable cookie jar from a local login for this example and keep the file out of Git.

## Testing

```sh
npm test
npm run test:watch
npm run test:coverage
npm run lint
```

Vitest discovers `*.test.js` under `tests/`, and V8 writes coverage to `coverage/`. The default tests use isolated fixtures. For the opt-in HTTP and both Socket.IO transport checks, install the companion client's locked dependencies in `../trello-client` and allow loopback networking:

```powershell
$env:TRELLO_LOOPBACK = '1'
npm test -- tests/integration/loopbackSmoke.test.js
Remove-Item Env:TRELLO_LOOPBACK
```

These checks use real local HTTP and transport with synthetic accounts and provider/database doubles. Use a real disposable replica set to verify transactions and write conflicts.

## Deployment

On Render use Node.js 24.x, `npm ci --omit=dev`, `npm start`, and `/v1/status` for the health check. The start script sets production mode and binds to `PORT`. Set the production origin to the exact HTTPS Vercel frontend origin and configure the frontend `VITE_API_URL` with the HTTPS API URL.

Startup ensures unique `users.email` values and the partial `unique_pending_board_invitation` index for active pending board/recipient pairs. Check permissions and inventory legacy duplicates with a read-only account before rollout.

```javascript
db.users.aggregate([
  { $group: { _id: '$email', count: { $sum: 1 } } },
  { $match: { count: { $gt: 1 } } }
])
db.invitations.aggregate([
  { $match: { type: 'BOARD_INVITATION', 'boardInvitation.status': 'PENDING', _destroy: false } },
  { $group: { _id: { boardId: '$boardInvitation.boardId', inviteeId: '$inviteeId' }, count: { $sum: 1 } } },
  { $match: { count: { $gt: 1 } } }
])
```

Agree on a reconciliation process if the inventory finds duplicates. Startup does not rewrite old records. Avoid running an old invitation writer alongside the new one after introducing the constraint. Keep a verifier that recognizes stored resend candidates when rolling an API back.

Verify health, cookies, CORS, both realtime transports and Gmail/Cloudinary using a release-like environment. Hosted settings and live providers require separate verification.

## Known limitations

- Logout clears browser cookies. Previously issued refresh tokens can still be used until expiry, including after a password change.
- Separate sessions can supersede one another's same-set reorder. Transactions and ID checks protect membership consistency.
- Board titles paginate deterministically across tied titles, while concurrent inserts and deletes can still shift offset-based pages.
- Invitation delivery is real-time. Board and card changes use REST, and notification history and comments currently have no separate paging endpoint.

Maintained by [hwink09](https://github.com/hwink09).
