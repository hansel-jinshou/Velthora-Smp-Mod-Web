# Velthora SMP Community Portal v4

A multi-page, mobile-responsive Bedrock community portal. The frontend is plain, readable HTML/CSS/JavaScript; the optional live service is a separately hosted Node.js API with SQLite and WebSockets.

## Folder layout

```text
kaelthor-portal/
├── docs/                         # Static website / GitHub Pages root
│   ├── index.html                # Actual home dashboard (not a redirect)
│   ├── pages/                    # One HTML file per portal page
│   ├── assets/
│   │   ├── css/                  # Shared theme and responsive sidebar
│   │   ├── js/                   # Shared API client and page controllers
│   │   ├── mods/                 # Official downloadable addon releases
│   │   └── releases/             # Version changelogs
│   ├── latest.json
│   └── releases.json
├── backend/
│   ├── src/server.js             # Readable Express API + WebSocket server
│   ├── src/hash-password.js      # Admin password hash helper
│   ├── data/                     # Persistent SQLite database (not committed)
│   └── uploads/                  # User mods and forum media (not committed)
└── integrations/bedrock/         # Server bridge API contract and setup notes
```

## Navigation and page roles

- **Overview** is the real landing page, with a collapsible left sidebar (drawer on mobile).
- **Browse Mods** is the community catalogue. Mod publishing is available from the Browse page, not the forum post composer.
- **My Mods** lists the signed-in player's published mods and always displays the official Kaelthor main addon. The owner sees the owner release controls in Admin Sanctum.
- **Import Mods** selects a local `.mcaddon` / `.mcpack` and hands the file to the device for Minecraft import. It does not publish it.
- **Forums** lists community discussions. **Create Post** is where players publish forum posts.
- Forum posts accept up to six website-only image/video attachments. The media appears on the website and is not embedded into Minecraft.
- **Chats** separates Public, Guild and Friend chat. Direct messages require accepted friendships. Guild membership must be synchronized by the trusted Bedrock bridge.
- **Friends** sends and accepts friend requests.
- Economy, cart, portal mail, trading, announcements, leaderboard, update history, server information, settings and the protected admin page have their own sections.

## Open in an HTML editor

Open `docs/index.html`. Keep the `docs/assets/` and `docs/pages/` folders beside it. No frontend build step is needed. The design can be previewed without the API; live account, upload, chat, forum, shop and player-data features require the backend.

## Publish on GitHub Pages

Upload the **contents** of `docs/` to the GitHub repository root, or configure Pages to publish the `/docs` folder from the main branch. GitHub Pages serves only the static frontend; it does not run Node.js, SQLite or WebSockets.

## Deploy the backend separately

Requires Node.js 20+, persistent disk storage, HTTPS and WebSocket support.

1. Deploy `backend/` to a Node.js host.
2. Run `npm install` and copy `.env.example` to `.env`.
3. Set a random `JWT_SECRET` (32+ characters), private `BEDROCK_BRIDGE_TOKEN`, `CORS_ORIGIN` to your website origin, and persistent database/upload paths.
4. Generate a bcrypt hash with `node src/hash-password.js`. Put the hash in `ADMIN_PASSWORD_HASH`; do not put a plain password in the repository.
5. The protected owner identity is fixed as `SoulLibrarian71` / XUID `2535473808293260`. Keep `ADMIN_USERNAME=SoulLibrarian71` and `ADMIN_XUID=2535473808293260` in the private deployment environment. Change the password before first use because the old credential was disclosed in chat.
6. Start with `npm start`, then check `/api/health`.
7. Sign in to the portal, open Settings, and set the public API base URL.

Never commit `.env`, SQLite files, user uploads, bridge tokens or password hashes to a public repository. The initial admin password must be newly generated and privately configured.

## Live integration status

Implemented in the API: account login/password hashing, XUID-bound account provisioning endpoint, owner-only official main-addon release upload and publication (with backend-hosted .mcaddon download and changelog archive), mod catalogue/upload/update, player-owned mod listing, forum posts/replies/media upload, friend requests, public WebSocket chat, friend-only DM authorization, guild room membership checks, wallet/shop/cart/checkout, portal mail, trade offers, announcements, leaderboard queries and admin role checks.

Not yet live: the actual Bedrock-to-API transport. The addon release 7.12.6 adds `/kaelthor:community` to show server/portal setup information; it does **not** implement `/password`, player XUID sync, economy sync, guild sync or item grants. Those require a trusted bridge compatible with your specific server host/runtime. See `integrations/bedrock/README.md`.

The website can display images and videos attached to forum posts. Those attachments are web-only; Minecraft players do not receive them in-game.

## Validation

JavaScript syntax checks, JSON parsing, HTML file/reference checks and ZIP integrity checks are run for this package. The backend has not been deployed to your host, and no live Bedrock server, account, chat or economy test is claimed.

## Official main addon publishing

Sign in as SoulLibrarian71 with the linked owner XUID, open Admin Sanctum, and use **Update official Kaelthor addon**. Upload a `.mcaddon`, enter a new `major.minor.patch` version, release title, short notes and full changelog. The backend stores the release and serves it as the current official download; the frontend then shows it in Browse Mods, My Mods and Update History. Only XUID `2535473808293260` can publish this main addon. Other administrators can still moderate community mods, grant admins, publish announcements and create shop products. The owner account is protected from revocation.
