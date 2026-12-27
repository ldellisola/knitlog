# Deploy

One container, `ghcr.io/ldellisola/knitlog`, for amd64 and arm64. Everything it stores is one SQLite file in the `/data` volume.

## The login comes first

knitlog has no login. Whoever can reach it can read, change and delete everything, so only expose it through a reverse proxy that asks for one. [`compose.example.yaml`](../compose.example.yaml) does this with a Traefik middleware. Do not publish the container's port.

## Run

1. Copy `compose.example.yaml` to `compose.yaml` on the server and set your address, network, certificate resolver and login.
2. `docker compose up -d --wait`
3. Check the login, from a private browser window or with `curl -i https://knitlog.example.com/api/state`. You must get the login page, a redirect to it or a 401, never `{"patterns":…`.
4. Open the address on your phone, sign in, and add it to the home screen.

If the image cannot be pulled, it is still private: GitHub makes new packages private. Make it public in the package's settings, or run `docker login ghcr.io` on the server.

### The installed app and the login

- **Manifest and icons.** Phones fetch these without cookies, so behind a login the app may not install. The second router in the example lets only those files through.
- **Service worker.** `/sw.js` needs no exception: the browser sends your cookie with it. It cannot be redirected, so while you are signed out the app simply does not update.
- **When the login expires.** The app keeps working from the device but cannot sync. Sign in again at `/sign-in`, which always goes to the server instead of the offline copy. A long session, say a month, makes this rare.
- **Same address.** Offline data belongs to the address. After moving to another one, let every device sync first.

## Update

Back up, then:

```sh
docker compose pull && docker compose up -d --wait
```

Database changes are applied at start. To go back to an older version, use its commit as the tag (`ghcr.io/ldellisola/knitlog:<commit sha>`) and restore the backup from before the update.

## Back up

Safe while the app is running. Do not copy `knitlog.db` directly: recent changes may still be in the file next to it.

```sh
docker compose exec -T knitlog node -e "new (require('better-sqlite3'))('/data/knitlog.db').backup('/tmp/knitlog.db')" \
  && docker compose cp knitlog:/tmp/knitlog.db "knitlog-$(date +%F).db"
```

## Restore

If the database is simply gone, start with an empty one: each device notices and sends everything it has.

To go back to a backup instead, use the commands below. This replaces everything on the server, and then on your devices: they drop what the backup does not have, except changes they had not sent yet.

```sh
docker compose stop knitlog
docker compose run --rm -T knitlog sh -c 'rm -f /data/knitlog.db-* && cat > /data/knitlog.db' < knitlog-2026-01-31.db
docker compose up -d --wait
```
