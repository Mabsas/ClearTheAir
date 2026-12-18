# Clear the Air — Lung Pinball

A lightweight event game and prize-redemption app.

## Project structure

- `client/` — React + Vite frontend and the Canvas game UI.
- `server/` — Express API and PostgreSQL access.
- `server/migrations/` — SQL migrations.

The existing single-file Canvas game will be migrated into `client/src/game/` in a later step. This starter intentionally keeps the game engine separate from React UI.

## Requirements

- Node.js 20+
- npm
- PostgreSQL database (Neon is suitable)

## Local setup

### 1. Server

```bash
cd server
npm install
cp .env.example .env
# Set DATABASE_URL and STAFF_PIN in .env
npm run dev
```

Apply the initial schema to your database:

```bash
npm run db:migrate
```

API health check: http://localhost:5000/api/health

### 2. Client

In a second terminal:

```bash
cd client
npm install
cp .env.example .env
npm run dev
```

Open the Vite URL shown in the terminal.

## Initial event flow

1. A guest starts a game; the API creates a game session.
2. The guest plays without creating an account.
3. At game over, the guest submits a display name and score.
4. Scores at or above 15,000 qualify for a voucher.
5. Staff opens the protected redemption page and checks the voucher.
6. Staff confirms redemption; the API allows each voucher to be redeemed once.

## Important security note

The pinball simulation runs in the browser, so a submitted score is not cryptographically proven by the server. The API will enforce session submission rules and basic score validation, but this is deterrence rather than cheat-proof scoring. For a simple in-person event, keep the workflow straightforward and have staff verify the voucher on the server before handing out a gift.

## Environment variables

See `client/.env.example` and `server/.env.example`. Never commit real credentials.

## Current status

This commit establishes the application foundation and database schema. The original game engine, score submission UI, QR voucher display, and staff redemption screen are the next implementation steps.
