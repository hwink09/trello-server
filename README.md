# Trello Clone API

A robust and scalable RESTful API for a Trello-like task management application, built with Node.js, Express, and MongoDB. This backend service provides comprehensive board, column, and card management features, along with real-time collaboration capabilities using Socket.IO.

[![Node.js](https://img.shields.io/badge/Node.js-24+-green.svg)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5-blue.svg)](https://expressjs.com/)
[![MongoDB Driver](https://img.shields.io/badge/MongoDB%20Driver-7-green.svg)](https://www.mongodb.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## 📋 Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Getting Started](#getting-started)
- [Testing](#testing)
- [Project Structure](#-project-structure)
- [Environment Variables](#-environment-variables)
- [Real-time Events](#-real-time-events)
- [Authentication](#-authentication)
- [File Upload](#-file-upload)
- [Contributing](#-contributing)
- [License](#-license)
- [Author](#-author)

---

## ✨ Features

### User Management

- ✅ User registration with email verification before activation
- ✅ Secure authentication with JWT (Access & Refresh Tokens)
- ✅ HTTP-only cookie-based token storage
- ✅ Profile management with avatar upload
- ✅ Password encryption using bcryptjs

### Board Management

- ✅ Create public/private boards
- ✅ Multi-user boards with owner and member roles
- ✅ Board listing with pagination and search
- ✅ Drag & drop support for columns and cards
- ✅ Board invitation system

### Column & Card Operations

- ✅ Create, update, and delete columns
- ✅ Create, update, and delete cards
- ✅ Move cards between columns
- ✅ Card cover image upload
- ✅ Card member management

### Real-time Collaboration

- ✅ Socket.IO integration for live updates
- ✅ Real-time board invitation notifications
- ✅ Instant collaboration across multiple users

### Additional Features

- ✅ Account verification email through the Gmail API
- ✅ Image storage with Cloudinary
- ✅ CORS configuration for secure cross-origin requests
- ✅ Centralized error handling
- ✅ Input validation with Joi
- ✅ Production-ready deployment configuration

---

## 🛠 Tech Stack

### Backend Framework

- **Node.js** (24+) - JavaScript runtime with native ESM
- **Express.js** (5.x) - Web application framework

### Database

- **MongoDB Node.js driver** (7.x) - Database client
- **MongoDB Atlas** - Cloud database hosting

### Authentication & Security

- **jsonwebtoken** (9.x) - JWT token generation and verification
- **bcryptjs** (3.x) - Password hashing
- **cookie-parser** (1.4.7) - Cookie parsing middleware

### File Upload & Storage

- **Multer** (2.x) - Multipart form data handling
- **Cloudinary** (2.x) - Cloud-based image storage

### Real-time Communication

- **Socket.IO** (4.x) - Bidirectional event-based communication

### Validation & Utilities

- **Joi** (18.x) - Schema validation
- **Lodash** (4.x) - Utility functions

### Email Service

- **googleapis** - Gmail API v1 over HTTPS with OAuth 2.0

### Developer Tools

- **ESLint** (10.x) - Code linting with Flat Config
- **Node.js watch mode** - Development auto-restart
- **dotenv** - Environment variable management

---

## Getting Started

Use Node.js 24 or newer. Copy `.env.example` to `.env`, then configure MongoDB and the other services you use.

```sh
npm ci
npm run dev
npm run lint
```

Development runs with `BUILD_MODE=dev` and uses `LOCAL_DEV_APP_HOST` and `LOCAL_DEV_APP_PORT`. The status endpoint is `GET /v1/status`.

For production, set `PORT` and the service environment variables in your hosting platform. Install with `npm ci --omit=dev` and start with `npm start`. The start script sets `BUILD_MODE=production` and runs `src/server.js` directly.

## Testing

```sh
npm test
npm run test:watch
npm run test:coverage
```

Vitest discovers `*.test.js` only under `tests/`. Standalone password validation lives in `tests/unit/`. The authentication, upload, pending-invitation and verification-delivery suites live in `tests/integration/` and use isolated fixture settings and provider doubles. Tests use the existing `#src/` imports. V8 coverage is written to `coverage/`. Run the tests from this repository after installing its development dependencies.

---

## 📁 Project Structure

```
trello-api/
├── src/
│   ├── config/              # Configuration files
│   │   ├── cors.js          # CORS settings
│   │   ├── environment.js   # Environment variables
│   │   └── mongodb.js       # MongoDB connection
│   │
│   ├── controllers/         # Request handlers
│   │   ├── boardController.js
│   │   ├── cardController.js
│   │   ├── columnController.js
│   │   ├── invitationController.js
│   │   └── userController.js
│   │
│   ├── models/              # Database models
│   │   ├── boardModel.js
│   │   ├── cardModel.js
│   │   ├── columnModel.js
│   │   ├── invitationModel.js
│   │   └── userModel.js
│   │
│   ├── services/            # Business logic layer
│   │   ├── boardService.js
│   │   ├── cardService.js
│   │   ├── columnService.js
│   │   ├── invitationService.js
│   │   └── userService.js
│   │
│   ├── routes/              # API routes
│   │   └── v1/
│   │       ├── boardRoute.js
│   │       ├── cardRoute.js
│   │       ├── columnRoute.js
│   │       ├── invitationRoute.js
│   │       ├── userRoute.js
│   │       └── index.js
│   │
│   ├── middlewares/         # Custom middleware
│   │   ├── authMiddleware.js
│   │   ├── errorHandlingMiddleware.js
│   │   └── multerUploadMiddleware.js
│   │
│   ├── validations/         # Input validation schemas
│   │   ├── boardValidation.js
│   │   ├── cardValidation.js
│   │   ├── columnValidation.js
│   │   ├── invitationValidation.js
│   │   └── userValidation.js
│   │
│   ├── providers/           # External service providers
│   │   ├── CloudinaryProvider.js
│   │   ├── JwtProvider.js
│   │   └── SendMailProvider.js
│   │
│   ├── sockets/             # Socket.IO event handlers
│   │   └── inviteUserToBoardSocket.js
│   │
│   ├── utils/               # Utility functions
│   │   ├── algorithms.js
│   │   ├── ApiError.js
│   │   ├── constants.js
│   │   ├── formatters.js
│   │   └── validators.js
│   │
│   └── server.js            # Application entry point
│
├── eslint.config.js        # ESLint Flat Config
├── jsconfig.json            # JavaScript configuration
├── package.json             # Project dependencies
└── README.md                # Project documentation
```

---

## 🔐 Environment Variables

Create a `.env` file in the root directory with the following variables:

```env
# Application
AUTHOR=YourName
BUILD_MODE=dev
LOCAL_DEV_APP_HOST=localhost
LOCAL_DEV_APP_PORT=8017
# PORT=8017 # Required when using npm start outside a hosting platform

# Database
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net
DATABASE_NAME=trello-api

# Frontend origins
WEBSITE_DOMAIN_DEV=http://localhost:5173
WEBSITE_DOMAIN_PRODUCTION=https://your-production-domain.com

# JWT Configuration
ACCESS_TOKEN_SECRET_SIGNATURE=your-access-token-secret-key-here
ACCESS_TOKEN_LIFE=1h
REFRESH_TOKEN_SECRET_SIGNATURE=your-refresh-token-secret-key-here
REFRESH_TOKEN_LIFE=14days

# Email Configuration (Gmail API)
GOOGLE_CLIENT_ID=your-oauth-client-id
GOOGLE_CLIENT_SECRET=your-oauth-client-secret
GOOGLE_REFRESH_TOKEN=your-oauth-refresh-token
EMAIL_USER=your-gmail@gmail.com
EMAIL_NAME='Hwink Trello'

# Cloudinary
CLOUDINARY_CLOUD_NAME=your-cloudinary-cloud-name
CLOUDINARY_API_KEY=your-cloudinary-api-key
CLOUDINARY_API_SECRET=your-cloudinary-api-secret
```

Express and Socket.IO share the same CORS configuration. Set `WEBSITE_DOMAIN_PRODUCTION` for `BUILD_MODE=production` and `WEBSITE_DOMAIN_DEV` for other modes. Each value is one frontend origin, including the scheme and port if applicable. Requests with a matching `Origin` can include credentials. Requests without an `Origin` header are also allowed.

### Environment Variable Descriptions

| Variable                         | Description                           |
| -------------------------------- | ------------------------------------- |
| `MONGODB_URI`                    | MongoDB connection string             |
| `DATABASE_NAME`                  | Name of your MongoDB database         |
| `ACCESS_TOKEN_SECRET_SIGNATURE`  | Secret key for signing access tokens  |
| `REFRESH_TOKEN_SECRET_SIGNATURE` | Secret key for signing refresh tokens |
| `GOOGLE_CLIENT_ID`               | Google Cloud OAuth client ID          |
| `GOOGLE_CLIENT_SECRET`           | Google Cloud OAuth client secret      |
| `GOOGLE_REFRESH_TOKEN`           | Refresh token for the Gmail sender    |
| `EMAIL_USER`                     | Gmail address authorized by the refresh token |
| `EMAIL_NAME`                     | Sender display name                   |
| `CLOUDINARY_CLOUD_NAME`          | Your Cloudinary cloud name            |
| `CLOUDINARY_API_KEY`             | Your Cloudinary API key               |
| `CLOUDINARY_API_SECRET`          | Your Cloudinary API secret            |

### Gmail API on Render

Enable the Gmail API in the Google Cloud project and grant offline access to the sender account with the `https://www.googleapis.com/auth/gmail.send` scope. Set the five email variables in Render and set `WEBSITE_DOMAIN_PRODUCTION` to the frontend origin that handles `/account/verification`. The backend uses the refresh token over HTTPS with the configured Gmail address. No custom domain or backend OAuth callback is required. [Gmail API authorization](https://developers.google.com/workspace/gmail/api/auth/web-server)

Google refresh tokens issued for an external OAuth app in **Testing** expire after seven days when using Gmail scopes. For ongoing production delivery, move the OAuth app to **In Production**, obtain a fresh token for the sender, and update `GOOGLE_REFRESH_TOKEN` in Render. [Google OAuth refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)

The backend creates a unique index on `users.email` at startup to prevent concurrent registrations from sending duplicate messages. The MongoDB account needs permission to create the index. If an existing database contains duplicate email values, reconcile those records before deploying.

### Email Verification API

Registration, login, verification, and resend trim surrounding whitespace in email addresses and preserve the stored casing for compatibility.

New passwords supplied during registration or password change keep the existing composition rules and must fit in 72 UTF-8 bytes. Multibyte characters count toward the byte limit. Login and current-password checks preserve the existing comparison behavior for accounts created before the cap.

| Endpoint | JSON request | Response |
| --- | --- | --- |
| `POST /v1/users/register` | `{ "email": "user@example.com", "password": "Password123" }` | `201` with the existing public user object after Gmail accepts the message. `409` for a duplicate email, `422` for invalid input, or `429` when rate limited. |
| `POST /v1/users/login` | `{ "email": "user@example.com", "password": "Password123" }` | `200` with the public user object and HttpOnly session cookies. Invalid credentials return the same generic `406`. Valid credentials for an account awaiting verification return `406` with `code: "ACCOUNT_VERIFICATION_REQUIRED"`. Malformed input returns `422` and rate-limited requests return `429`. |
| `POST /v1/users/resend-verification` | `{ "email": "user@example.com" }` | `202` with the same generic message for all account-level outcomes. `422` for invalid input or `429` with `Retry-After` in seconds for the IP limit. |
| `PUT /v1/users/verify` | `{ "email": "user@example.com", "token": "<token-from-link>" }` | `200` with the public user object after activation. `404` for a missing or deleted account, `406` for an invalid or expired token (with `code: "VERIFICATION_TOKEN_INVALID"`) or an already active account, or `422` for invalid input. |

When registration creates an account and email submission fails, it returns `502`. The client can offer resend when it receives `code: "VERIFICATION_EMAIL_SEND_FAILED"`.

```json
{
  "statusCode": 502,
  "code": "VERIFICATION_EMAIL_SEND_FAILED",
  "message": "Your account was created, but we could not send the verification email. Please request a new email.",
  "accountCreated": true,
  "verificationEmailSent": false
}
```

The resend acknowledgement is `{ "message": "If your account requires verification, a verification email will be sent." }`. It covers ineligible accounts, account cooldowns, hourly limits, and delivery failures. Requests that reach Gmail can take longer than requests blocked by account limits. MongoDB enforces 60 seconds between resend attempts and up to five attempts in a rolling hour, including failures. A failed registration email can be retried as soon as the registration cooldown is cleared.

Login, registration, and resend have separate per-instance rate limits of 30, 10, and 30 requests per 15 minutes per IP, respectively. A `429` includes `Retry-After` in seconds, exposed to the configured frontend origin through credentialed CORS. Express still uses the connection IP with its default proxy settings. Requests reaching the app through the same Render proxy can share a budget. Verify the trusted proxy boundary before changing IP attribution.

Verification links retain `/account/verification?token=…&email=…`. Set `WEBSITE_DOMAIN_PRODUCTION` to the HTTPS frontend origin before starting delivery in production. HTTP verification links are rejected in production. New tokens are hashed at rest, expire after 24 hours, and are consumed atomically on activation. Legacy inactive users whose records lack an expiration must request a new link. Existing active accounts can keep signing in.

Resend reserves the cooldown attempt and stores the candidate token hash and expiry in the same atomic write before calling Gmail. The previous valid link remains usable during delivery. A confirmed send promotes the latest candidate and retires older links. If delivery or promotion is uncertain, previously stored unexpired links are still eligible. The first successful verification consumes all links. Older servers do not read candidate hashes, so keep a compatible verifier available once the new resend flow has issued links.

---

## 🔄 Real-time Events

The application uses Socket.IO for real-time collaboration features.

### Board invitations

Create an invitation through `POST /v1/invitations/board` with `{ "inviteeEmail": "user@example.com", "boardId": "<id>" }`. The first request returns `201` with the invitation and sends the existing Socket.IO notification to the authenticated recipient. A repeated request for the same pending board/recipient returns that same invitation with `200` and does not send another event. Accepted, rejected and soft-deleted invitations are outside the pending constraint.

Before rollout, inventory pending duplicates using a read-only account in the target database:

```javascript
db.invitations.aggregate([
  { $match: { type: "BOARD_INVITATION", "boardInvitation.status": "PENDING", _destroy: false } },
  { $group: { _id: { boardId: "$boardInvitation.boardId", inviteeId: "$inviteeId" }, count: { $sum: 1 } } },
  { $match: { count: { $gt: 1 } } }
]);
```

If duplicates exist, agree which invitation remains pending and reconcile the rest with an authorized operator while preserving history. Startup repeats the read-only check and refuses to serve if it cannot enforce the partial unique index `unique_pending_board_invitation`. It does not modify duplicate records. Verify the writer and index together in staging and avoid running the old insert-only writer alongside the new writer once the constraint is active.

### Server-to-Client Events

#### User Invited Notification

The event goes only to the authenticated recipient's room. Use the invitation `_id` to merge events with `GET /v1/invitations` and refresh the list on each connection to recover missing events. Reply through `PUT /v1/invitations/board/<id>` and apply the returned status to the same row.

```javascript
socket.on("BE_USER_INVITED_TO_BOARD", (invitation) => {
  // Handle real-time invitation notification
  console.log("New invitation received:", invitation);
});
```

---

## 🔒 Authentication

This API uses a dual-token authentication system:

1. **Access Token**: Short-lived token (1 hour) for API authorization
2. **Refresh Token**: Long-lived token (14 days) for obtaining new access tokens

Both tokens are stored as HTTP-only cookies with the following settings:

- `httpOnly: true` - Prevents JavaScript access
- `secure: true` - HTTPS only
- `sameSite: 'none'` - Cross-site request support
- `maxAge: 14 days` - Cookie expiration

### Authorization Header

For protected routes, include the access token in cookies (automatically sent by browser) or use:

```
Cookie: accessToken=your-token-here
```

---

## 📤 File Upload

The API supports file uploads for:

- **User Avatars**: Uploaded via `/users/update`
- **Card Covers**: Uploaded via `/cards/:id`

### Upload Specifications

- **Storage**: Cloudinary cloud storage
- **Middleware**: Multer for multipart/form-data handling
- **Supported formats** — JPEG and PNG, up to 10 MiB per file. The API checks declared type and buffered image structure. The Cloudinary upload is restricted to image assets in those formats.
- **Validation responses** — `413` for a file over the size limit and `422` for invalid image content, mismatched types or malformed multipart fields. Card board access is checked before a cover is buffered. A failed provider upload leaves the stored image URL unchanged.
- **Field Names**:
  - `avatar` for user profile pictures
  - `cardCover` for card cover images

### Example Upload Request

```bash
curl -X PUT http://localhost:8017/v1/users/update \
  -H "Cookie: accessToken=your-token" \
  -F "username=johndoe" \
  -F "avatar=@/path/to/image.jpg"
```

---

## 🤝 Contributing

Contributions are welcome! Please follow these steps:

1. **Fork the repository**
2. **Create a feature branch**
   ```bash
   git checkout -b feature/amazing-feature
   ```
3. **Commit your changes**
   ```bash
   git commit -m 'Add some amazing feature'
   ```
4. **Push to the branch**
   ```bash
   git push origin feature/amazing-feature
   ```
5. **Open a Pull Request**

### Coding Standards

- Follow the existing code style
- Use ESLint for code linting
- Write meaningful commit messages
- Add comments for complex logic
- Test your changes before submitting

---

## 📄 License

This project is licensed under the **MIT License** - see the [LICENSE](LICENSE) file for details.

---

## 👨‍💻 Author

**Hwink**

- GitHub: [@hwink09](https://github.com/hwink09)

---

## 🙏 Acknowledgments

- Built with love using the MERN stack
- Inspired by Trello's powerful project management features
- Special thanks to all contributors and the open-source community

---

## 📞 Support

If you have any questions or need help, please:

- Open an issue on GitHub
- Contact via YouTube channel
- Check the documentation above

---

<div align="center">
  <p>Made with ❤️ by Hwink</p>
  <p>⭐ Star this repo if you find it helpful!</p>
</div>
