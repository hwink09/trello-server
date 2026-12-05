# Hwink Trello API

The Node.js backend for Hwink Trello, a collaborative Kanban application. It serves the versioned REST API for accounts and boards and delivers board invitations over Socket.IO.

![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-339933?logo=nodedotjs&logoColor=white)
![Express 5](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-database-47A248?logo=mongodb&logoColor=white)
![Socket.IO 4](https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio&logoColor=white)

[API repository](https://github.com/hwink09/trello-server) · [Backend on Render](https://hwink-trello-server.onrender.com) · [API health check](https://hwink-trello-server.onrender.com/v1/status) · [Frontend repository](https://github.com/hwink09/trello-client) · [Live demo](https://hwink-trello-web-six.vercel.app)

## Overview

The API verifies accounts, manages sessions, and stores boards, columns, cards, and invitations in MongoDB. It enforces board membership when the frontend reads or modifies board content and uses transactions for changes that span related records.

## Features

- Account registration, email verification and resend, cookie-based sign-in, session refresh, and profile and password updates.
- Board creation, details, title search, and pagination. Board owners and members can access board content, and owners can change the board type.
- Column and card creation, updates, deletion, and reordering. Cards can move between columns on the same board and support descriptions, comments, and member assignments.
- Board invitations with acceptance and rejection, persisted history for recipients, and live delivery of new invitations.
- JPEG and PNG uploads for avatars and card covers, with a 10 MiB limit per image.
- Joi request validation, MongoDB ObjectId checks, rate limits on registration, login, and verification resend, and centralized JSON error responses.

## Tech stack

| Area | Technology |
| --- | --- |
| Runtime and HTTP | Node.js 24+, native JavaScript ES modules, Express 5 |
| Database | MongoDB with the official Node.js driver |
| Authentication | HS256 JWTs via jsonwebtoken, HttpOnly cookies, bcryptjs password hashing |
| Validation and uploads | Joi, Multer |
| Real-time communication | Socket.IO 4 |
| Email | Gmail API via Google OAuth 2.0 |
| Image storage | Cloudinary |
| Development | npm, Node.js watch mode, ESLint, Vitest with V8 coverage |

## Architecture

Express and Socket.IO share one HTTP server. At startup, the server connects to MongoDB and ensures indexes for unique user emails and active pending board invitations before listening.

HTTP requests pass through cookie parsing, CORS, and JSON parsing before reaching the `/v1` router. Routes apply authentication, parameter and body validation, or multipart handling as needed. Controllers translate HTTP inputs and return responses. Services enforce board and account rules and coordinate transactions. Models define collection schemas and perform MongoDB queries. Providers handle JWTs, Gmail delivery, and Cloudinary uploads.

```mermaid
flowchart LR
    Client[Frontend] -->|REST| Express[Express middleware and v1 routes]
    Express --> Route[Route authentication and validation]
    Route --> Controllers
    Controllers --> Services
    Services --> Models
    Models --> MongoDB[(MongoDB)]
    Route --> JWT[JWT provider]
    Services --> JWT
    Services --> External[Gmail and Cloudinary providers]
    Controllers -->|New board invitation| Socket[Socket.IO]
    Client -->|Cookie-authenticated handshake| Socket
    Socket --> JWT
    Socket -->|Invitation to recipient room| Client
```

Errors forwarded through Express are serialized as `statusCode` and `message`, with a machine-readable `code` for selected application errors. Invalid input generally returns `422`, and internal `500` responses use a generic message.

## Project structure

```text
.
├── src/
│   ├── server.js        # Startup, HTTP and Socket.IO, and shutdown
│   ├── config/          # Environment, CORS, and MongoDB connection
│   ├── routes/v1/       # REST endpoints by resource
│   ├── controllers/    # HTTP handlers and responses
│   ├── middlewares/    # Authentication, uploads, and error handling
│   ├── validations/    # Route input schemas and validation
│   ├── services/       # Business rules and transaction boundaries
│   ├── models/         # MongoDB collection schemas and operations
│   ├── providers/      # JWT, Gmail, and Cloudinary adapters
│   ├── sockets/        # Socket authentication and invitation delivery
│   ├── templates/      # Verification email template
│   └── utils/          # Shared constants, formatters, and validators
├── tests/               # Unit and integration suites
└── .env.example         # Environment template
```

## Getting started

Use Node.js 24 or later, npm, and a MongoDB Atlas cluster or local replica set that supports transactions. Assign the database user permissions to read and write application data and create indexes. Use a disposable database for local development.

```sh
git clone https://github.com/hwink09/trello-server.git
cd trello-server
npm ci
cp .env.example .env
```

In PowerShell, use `Copy-Item .env.example .env` for the last step. Set the database connection, bind address, frontend origin, and JWT settings in `.env`. Configure Gmail for registration and verification emails and Cloudinary for avatar and card cover uploads.

```sh
npm run dev
```

With the example bind settings below, check `http://localhost:8017/v1/status`. Run the companion frontend at the origin configured in `WEBSITE_DOMAIN_DEV`. Browser requests that use session cookies must include credentials.

To run in production mode, set `PORT` and `WEBSITE_DOMAIN_PRODUCTION`, supply the other production environment values, and run `npm start`. The start script sets `NODE_ENV=production` and `BUILD_MODE=production`. Browser sessions in production use secure cookies, so serve the API over HTTPS.

## Environment variables

The server loads `.env` with dotenv and also reads environment variables supplied by the host. Use [`.env.example`](.env.example) as a template. The values below are examples or placeholders. Keep real credentials in your local `.env` or hosting environment.

### Application and database

| Variable | When to set it | Purpose and example |
| --- | --- | --- |
| `BUILD_MODE` | Set by the npm scripts | Selects mode-specific configuration. `dev` for `npm run dev`, `production` for `npm start`. |
| `LOCAL_DEV_APP_HOST` | Development | HTTP bind host, for example `localhost`. |
| `LOCAL_DEV_APP_PORT` | Development | HTTP bind port, for example `8017`. |
| `PORT` | Production | Runtime HTTP port, for example `10000` for a local production-mode run. Render supplies it on the host. |
| `AUTHOR` | Optional | Startup log label. Defaults to `Anonymous`. |
| `MONGODB_URI` | Startup | Connection URI, for example `mongodb://localhost:27017/trello_dev?replicaSet=rs0`. |
| `DATABASE_NAME` | Both modes | Application database, for example `trello_dev`. If omitted, the MongoDB driver uses its default database selection. |

### CORS and frontend URLs

| Variable | When to set it | Purpose and example |
| --- | --- | --- |
| `WEBSITE_DOMAIN_DEV` | Development frontend and verification | Allowed frontend origin and verification-link base, for example `http://localhost:5173`. |
| `WEBSITE_DOMAIN_PRODUCTION` | Production frontend and verification | Production frontend origin and verification-link base, for example `https://hwink-trello-web-six.vercel.app`. Production verification links require HTTPS. |

Each mode allows a single browser origin with credentials. Use the exact frontend scheme, host, and port. Requests without an Origin header are allowed by the origin policy, and protected routes still require session credentials.

### Authentication

| Variable | When to set it | Purpose and example |
| --- | --- | --- |
| `ACCESS_TOKEN_SECRET_SIGNATURE` | Login and protected requests | Access JWT signing key, placeholder `replace-with-random-access-secret`. |
| `REFRESH_TOKEN_SECRET_SIGNATURE` | Login and refresh | Separate refresh JWT signing key, placeholder `replace-with-random-refresh-secret`. |
| `ACCESS_TOKEN_LIFE` | Login and refresh | Access JWT lifetime, for example `1h`. |
| `REFRESH_TOKEN_LIFE` | Login | Refresh JWT lifetime and initial session cookie lifetime, for example `14d`. |

### Email provider

| Variable | When to set it | Purpose and example |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Verification email | Google OAuth client ID, placeholder `your-client-id.apps.googleusercontent.com`. |
| `GOOGLE_CLIENT_SECRET` | Verification email | Google OAuth client secret, placeholder `your-client-secret`. |
| `GOOGLE_REFRESH_TOKEN` | Verification email | OAuth refresh token for the Gmail sender, placeholder `your-google-refresh-token`. |
| `EMAIL_USER` | Verification email | Authorized sender address, for example `sender@example.test`. |
| `EMAIL_NAME` | Optional | Sender display name. Defaults to `Hwink Trello`. |

Enable Gmail API for the Google Cloud project and authorize the sending account with the `https://www.googleapis.com/auth/gmail.send` scope. [Gmail API authorization scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)

### Cloudinary

| Variable | When to set it | Purpose and example |
| --- | --- | --- |
| `CLOUDINARY_CLOUD_NAME` | Image uploads | Cloudinary cloud name, placeholder `your-cloud-name`. |
| `CLOUDINARY_API_KEY` | Image uploads | Cloudinary API key, placeholder `your-api-key`. |
| `CLOUDINARY_API_SECRET` | Image uploads | Cloudinary API secret, placeholder `your-api-secret`. |

## API reference

All paths below are relative to the `/v1` base path. In the authentication column, **Access cookie** means `accessToken` and **Refresh cookie** means `refreshToken`.

### Status and users

| Method | Endpoint | Description | Authentication |
| --- | --- | --- | --- |
| GET | `/status` | Check API availability. | Public |
| POST | `/users/register` | Create an account with `email` and `password` and send a verification link. | Public |
| POST | `/users/resend-verification` | Request a new verification email by `email`. Returns a generic `202` for valid requests. | Public |
| PUT | `/users/verify` | Activate an account with `email` and `token`. | Public |
| POST | `/users/login` | Sign in with `email` and `password` and set session cookies. | Public |
| DELETE | `/users/logout` | Clear the browser's session cookies. | Public |
| GET | `/users/refresh_token` | Replace the access cookie. Returns `204` on success. | Refresh cookie |
| GET | `/users/me` | Get the current active user's profile. | Access cookie |
| PUT | `/users/update` | Update `displayName`, change a password using `current_password` and `new_password`, or upload an `avatar`. | Access cookie |

### Boards

| Method | Endpoint | Description | Authentication |
| --- | --- | --- | --- |
| GET | `/boards` | List the user's boards with `page`, `itemsPerPage`, and optional title search through `q[title]`. | Access cookie |
| POST | `/boards` | Create a board with `title`, `description`, and `type`. | Access cookie |
| GET | `/boards/:id` | Get an accessible board with its columns, cards, owners, and members. | Access cookie |
| PUT | `/boards/:id` | Update board details or `columnOrderIds`. Only owners can change the board type. | Access cookie |
| PUT | `/boards/supports/moving_card` | Move a card between columns on the same board using `currentCardId`, `prevColumnId`, `nextColumnId`, `prevCardOrderIds`, and `nextCardOrderIds`. | Access cookie |

Board listing defaults to page 1 and 12 items per page, with a maximum page size of 100. It returns `boards` and `totalBoards`, ordered by title and then ID. Both `public` and `private` boards require owner or member access.

### Columns and cards

| Method | Endpoint | Description | Authentication |
| --- | --- | --- | --- |
| POST | `/columns` | Create a column on a board. | Access cookie |
| PUT | `/columns/:id` | Update the column title or `cardOrderIds`. | Access cookie |
| DELETE | `/columns/:id` | Delete the column and its cards. | Access cookie |
| POST | `/cards` | Create a card in a board column. | Access cookie |
| PUT | `/cards/:id` | Change one of title, description, `commentToAdd`, `incomingMemberInfo`, or multipart `cardCover`. | Access cookie |
| DELETE | `/cards/:id` | Delete a card and remove it from its column's order. | Access cookie |

Use `multipart/form-data` for the `avatar` and `cardCover` image fields. Multer checks file size, MIME type, and image bytes before Cloudinary upload. Oversized images return `413`, and invalid image uploads return `422`.

### Invitations

| Method | Endpoint | Description | Authentication |
| --- | --- | --- | --- |
| POST | `/invitations/board` | Invite an active account using `inviteeEmail` and `boardId`. | Access cookie |
| GET | `/invitations` | List invitations received by the signed-in user. | Access cookie |
| PUT | `/invitations/board/:invitationId` | Accept or reject as the recipient using `status` of `ACCEPTED` or `REJECTED`. Acceptance adds the recipient to the board. | Access cookie |

## Authentication

1. Register with an email address and password. The API stores a hashed verification token with a 24-hour expiry and sends a link to the frontend's `/account/verification` page. The frontend submits `email` and `token` to the API to activate the account. If sending fails after account creation, registration returns `502` and the user can request a resend.
2. Sign in with the verified account. The API returns the user profile and sets two HttpOnly cookies. `accessToken` is scoped to `/` and `refreshToken` to `/v1/users`. HTTP development uses `SameSite=Lax`. Production and development configured with an HTTPS frontend use `Secure` and `SameSite=None`.
3. Send the access cookie with protected requests. An expired access JWT returns `410`. Missing or invalid access credentials return `401`.
4. Call `GET /v1/users/refresh_token` with the refresh cookie when the access JWT expires. A valid refresh for an active account replaces the access cookie for the remaining session window. A rejected refresh returns `403` and clears both cookies.
5. Call `DELETE /v1/users/logout` to clear the browser cookies. Issued refresh tokens remain valid until their expiry.

Registration, login, and verification resend allow 10, 30, and 30 requests per 15 minutes per IP, respectively. Rate-limited responses use `429` and include `Retry-After`.

## Real-time communication

Socket.IO uses the same origin policy as REST and accepts polling and WebSocket connections. The handshake reads the access cookie, and each authenticated socket joins the room for its user ID. The server disconnects the socket when the access JWT expires. A handshake with missing or invalid access credentials is rejected with error data containing `SESSION_REQUIRED`.

| Server event | Recipient and payload |
| --- | --- |
| `BE_USER_INVITED_TO_BOARD` | Sent only to the recipient's `user:<id>` room after a new board invitation is saved. The payload is the same invitation object returned by the create endpoint, including inviter, invitee, and board summaries. |

Creating a new invitation returns `201`. Repeating an existing pending invitation returns `200` with the existing record and skips the real-time notification. Use `GET /v1/invitations` after reconnecting to retrieve invitations recorded while disconnected. Board and card updates use REST.

## Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the API with Node.js watch mode and development configuration. |
| `npm start` | Start the API in production mode. |
| `npm run lint` | Run ESLint over source, tests, and Vitest configuration with zero warnings allowed. |
| `npm run lint:fix` | Run ESLint with automatic fixes enabled. |
| `npm test` | Run the Vitest suite once. |
| `npm run test:watch` | Start Vitest in watch mode. |
| `npm run test:coverage` | Run Vitest with V8 coverage. |

Vitest discovers `tests/**/*.test.js` and uses isolated fixtures and test doubles. The opt-in loopback smoke test requires `TRELLO_LOOPBACK=1`, local networking, and the companion client with installed dependencies in `../trello-client`.

## Deployment

Configure the Node.js web service in the Render dashboard with the following settings.

| Setting | Value |
| --- | --- |
| Node.js | 24.x, which satisfies the repository's Node.js 24+ requirement |
| Build command | `npm ci --omit=dev` |
| Start command | `npm start` |
| Health check path | `/v1/status` |
| Port | Render supplies `PORT`, which the production server uses to listen. |
| Frontend origin | Set `WEBSITE_DOMAIN_PRODUCTION` to the exact HTTPS frontend origin. |

Provide a reachable transaction-capable MongoDB deployment, JWT signing keys, Gmail OAuth credentials for verification, and Cloudinary credentials for uploads. MongoDB must allow startup index creation for user emails and pending board invitations. [Render web services](https://render.com/docs/web-services)

## Related repository

The companion frontend is available in the [Hwink Trello client repository](https://github.com/hwink09/trello-client) and as a [live Vercel demo](https://hwink-trello-web-six.vercel.app).

## Author

[hwink](https://github.com/hwink09)
