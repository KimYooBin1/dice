# dice

Local phone-controlled dice table for 1-4 players.

## Run

```bash
npm install
npm run build
npm start
```

Open the printed `http://localhost:3000` URL on the host computer. Phones should scan the QR codes from the same Wi-Fi network.

For mobile motion permission on browsers that require a secure context, provide local HTTPS certificates:

```bash
HTTPS_KEY=/path/to/key.pem HTTPS_CERT=/path/to/cert.pem npm start
```

The game still runs over HTTP, but motion and haptic support depends on the mobile browser.

## Features

- 1-4 player local table setup
- QR-based phone controllers with reconnect tokens
- Turn-based Yahtzee-style 13 category scoring under the `dice` name
- 3D dice table with Rapier physics bodies
- PC and phone dice hold controls
- Phone motion shake events and best-effort vibration feedback
- Collapsible score board

## Scripts

- `npm run build`: type-check and build the browser client
- `npm test`: run unit tests
- `npm run lint`: run TypeScript checks
- `npm start`: serve the built client and Socket.IO server
