# Bedrock bridge contract

The website backend is separate from the Bedrock dedicated server. A trusted server-side bridge is required to synchronize player identity, wallets, guild membership and purchased items. Do not put the bridge token in browser JavaScript, resource-pack files or a public repository.

## Password linking

The API endpoint is ready:

`POST /api/game/set-password`

Headers:

```http
Content-Type: application/json
X-Bedrock-Token: YOUR_PRIVATE_BRIDGE_TOKEN
```

Body:

```json
{
  "username": "BedrockPlayerName",
  "xuid": "PLAYER_XUID",
  "password": "PLAYER_ENTERED_PASSWORD"
}
```

The API hashes the password with bcrypt (cost 12). Never log the request body or password. Apply per-XUID cooldowns and request limits in the bridge. The player must enter `/password <password>` in-game only after the bridge has been installed and connected. The current addon does not yet make this HTTP call; do not advertise the command as active until tested.

## Player synchronization

`POST /api/game/player-sync` accepts a bridge-authenticated payload with username, XUID, authoritative balance, level, rank, XP, playtime and an optional `guilds` string array. The XUID must already be linked to a portal account. Guild names are normalized and become the allowed guild chat rooms for that player.

## Shop delivery

- `GET /api/game/pending-deliveries?xuid=...` returns paid item deliveries awaiting fulfillment.
- `POST /api/game/deliveries/:id/ack` with `{ "xuid": "..." }` marks a delivery complete.

Checkout deducts the portal wallet, creates an order, queues delivery and sends a receipt to portal mail. The bridge must grant the correct in-game item before acknowledging. Add idempotency, retry limits and audit logging to the actual game integration. Do not acknowledge before the item is successfully granted.

## Network and security

- Use HTTPS for all bridge-to-API traffic.
- Keep `BEDROCK_BRIDGE_TOKEN` private and rotate it if exposed.
- Restrict CORS to the deployed portal origin.
- Do not trust a display name as identity; use the Bedrock XUID supplied by a trusted server-side bridge.
- The admin account is provisioned from private environment variables and a bcrypt hash. Admin grants require a linked username + XUID pair.
- The `/kaelthor:community` command in addon 7.12.6 only displays server and integration status. It does not register passwords or synchronize data.
