# Accounts and social features — v0.10

Both the Next.js export and the Vite client use the NestJS API. PostgreSQL and
Prisma store accounts, password hashes, sessions, profiles, friendships, internal
mail and room grants. Existing room-server JavaScript modules remain compatible.

## Start

From `D:\Study\For future\worlds`:

```powershell
docker compose up -d --build db realtime web
```

The server generates Prisma Client and applies committed SQL migrations before
listening. Open http://localhost:5173 and choose **Акаунт і пошта**. Registration
uses a unique lowercase login (3–24 letters/numbers/underscore) and a password
of 10–128 characters. Guest browsing/chat remain available.

Avatar, clothing and display name are saved through **Персонаж** when signed in.
The account dialog saves the biography. Registered room identities use `@login`;
guests cannot claim this prefix. Sessions last seven days and survive server
restarts. Passwords use salted scrypt; the database stores only session hashes.
Cookies use HttpOnly and SameSite=Lax. Logout revokes the current cookie and
disconnects that user's sockets; other valid device sessions may reconnect.

## Friends and mail

Send a friend request by login. Only its recipient can accept it; either side
can cancel/remove it. Reciprocal concurrent requests are serialized in the DB.
Only accepted friends can send internal mail. Sent/incoming messages remain in
PostgreSQL while the recipient is offline; recipients can mark them as read.
The friends rail refreshes every 15 seconds. The server only discloses a live
friend's room to accepted contacts allowed to enter that room. Select a friend
to visit, or select a friend in the same room to address a whisper.
Lists show the latest 200 friendship records and 100 messages. Use **Оновити
друзів і пошту** to refresh. This is internal Worlds mail, not SMTP email.

## Administrator and room access

New users always receive USER. To promote an existing account, run locally:

```powershell
docker compose exec realtime npm run account:admin -- your_login
```

Reload the page. ADMIN sees room-access controls in the account dialog: enter a
room's numeric ID, make it private, and add/remove account logins from its allow
list, or restore public access. IDs are available from `/api/rooms`.
Administrators bypass room grants. Guests and ungranted accounts cannot join
private online rooms, even with forged WebSocket messages. Access changes close
sockets in the affected room to recheck authorization.

Room grants protect online presence and chat. Original imported world geometry
is still publicly served static data, including previews/cached scenes; these
controls do not make the original asset files confidential.

## Persistence and deployment limits

The `account_data` Docker volume stores PostgreSQL. Normal container recreation
and `docker compose down` retain it. **`docker compose down -v` deletes accounts,
mail and the other named volumes.** Back up PostgreSQL before removing volumes.
The PostgreSQL port is not published to the host. Compose credentials are for
local development. For an HTTPS deployment set `PUBLIC_ORIGIN` to the exact
site origin and `COOKIE_SECURE=true`; configure production database credentials
and backups separately. Password recovery, external email verification, 2FA and
timed bans are not included in this release.

## Checks

```powershell
docker compose --profile test run --rm test npx playwright test tests/accounts.spec.ts tests/accounts-service.spec.ts
docker compose run --rm --no-deps web npx tsc -p tsconfig.server.json
docker compose exec -T realtime npx tsx tools/check-account-access.ts
```

The last check creates temporary test accounts and briefly makes an unused
public room private, verifies real PostgreSQL/HTTP/WebSocket authorization, then
removes those test accounts and restores public access.

## Role management and drafts

### Player checkpoints

Signed-in players save one current location in PostgreSQL every ten seconds
while playing and when returning to the launcher. Closing the tab also
requests a save, subject to browser delivery. Guests use browser storage.
GET /api/account/checkpoint reads the authenticated player's location.
POST validates the expected account, location, pose and current room access.
The stored world and room names are resolved against the current catalogue.
The last completed write wins across devices. A missing or restricted
destination does not produce a server resume link.

### Staff and creator access

Assign a role to a local test account with one of these commands.

```powershell
docker compose exec realtime npm run account:admin -- existing_login CREATOR
docker compose exec realtime npm run account:admin -- existing_login MODERATOR
docker compose exec realtime npm run account:admin -- existing_login USER
```

Refresh after changes. ADMIN and CREATOR can use WorldsShaper in the launcher.
Each gets one private PostgreSQL draft with up to 10 rooms and 50 objects per
room subject to a 23 KB save limit. Use manual save, or export JSON locally.
Saving with an outdated version returns HTTP 409. This draft format is
independent of the original .world files. Editing the imported rooms,
public hosting and collaborative editing remain pending.

Users can report a login in the account dialog. ADMIN and MODERATOR can
inspect the most recent 50 reports and actions, mute or unmute registered
players and terminate their sessions. A mute applies to room chat and voice.
It does not cover guests or internal mail. The ledger currently retains
records until deletion by a database administrator.
