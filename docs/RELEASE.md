# worlds.reboot website

The Ukrainian homepage and /guide/ are pre-rendered. The player runs in the browser. The guide does not start WebGL, load imported worlds or connect to a room. Both builds ship the same 1200 × 630 JPEG card and compressed WebP from the local Reception screenshot.

Leave WORLDS_PUBLIC_URL empty for local and private builds. They emit noindex, nofollow, a crawl exclusion and an empty sitemap. These settings do not secure a private server. Enforce invitations at the hosting boundary. The project name does not imply a registered domain.

For a public release, first verify the host and permission to redistribute the game and screenshots. Set WORLDS_PUBLIC_URL to the final HTTPS origin before building. The release Compose file passes it to Docker. For a direct build, export it into the build process. Keep the public address consistent with the server origin. Rebuild and verify /robots.txt, /sitemap.xml, /guide/ and /worlds-share.jpg. The sitemap and canonical links include only the two editorial routes. Shared room queries point to the homepage canonical.

After publishing, verify ownership in the search consoles you choose, submit the sitemap and inspect both pages. Check link previews, mobile PageSpeed and the 2.5 s LCP target on the actual host. The private checks in tests/site.spec.ts expect indexing off. Run tools/site-speed.ts with BASE_URL set to a local address for a Chromium sample. Local samples are sensitive to disk and CPU load.

# Local release rehearsal

This profile uses a separate database volume, a built Next.js export served by NestJS and a Caddy HTTPS reverse proxy. Only loopback port 8443 is bound. Keep SITE set to localhost. Set a new random URL-safe RELEASE_DB_PASSWORD in the ignored .env file. The value in .env.example is for parsing the configuration only.

```powershell
docker compose -f compose.release.yaml config --quiet
docker compose -f compose.release.yaml up -d --build
docker compose -f compose.release.yaml ps
docker compose -f compose.release.yaml logs --tail 100 game proxy
docker compose -f compose.release.yaml stop
```

Open https://localhost:8443 with a browser configured to trust the local test CA. Caddy forwards the same origin including WebSocket upgrades. The imported archive must already be available under public/imported. Database migrations apply on startup. The health endpoint checks the loaded catalogue. Check the PostgreSQL service health separately.

## Backup and recovery

For the development database, choose a fresh backup filename each time. Keep backups encrypted outside the repository. The following commands create a database dump in the container and copy it to a local ignored directory.

```powershell
New-Item -ItemType Directory -Force artifacts
docker compose exec db pg_dump -U worlds -Fc -f /tmp/worlds-backup.dump worlds
docker compose cp db:/tmp/worlds-backup.dump artifacts/worlds-backup.dump
docker compose exec db pg_restore --list /tmp/worlds-backup.dump
```

For the release stack add `-f compose.release.yaml` after `docker compose`. Test recovery on an isolated database. Use a new database name, create it with createdb, copy the dump to the isolated container and run pg_restore with --exit-on-error and --no-owner. Compare account, grant and message counts before any cutover. Roll back by deploying the last known working image against a compatible snapshot. Keep the old volume intact.

## Outstanding deployment work

Public access is disabled. Before considering external hosting, review asset redistribution rights, certificate provisioning, retention and deletion policies, session recovery, moderator procedures, client and proxy rate limits, database monitoring, backup recovery and measured concurrent load. Voice currently uses direct peer connections. Production NAT traversal requires separately provisioned TURN with temporary credentials. No media relay or recording service is configured.

