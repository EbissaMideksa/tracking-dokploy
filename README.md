# Asset Tracking (Dokploy)

Tracking app prepared for Dokploy Compose deployment.

## Deploy on Dokploy (10.117.66.20:3080)

1. In Dokploy, create a **Compose** application/service.
2. Point it to this repository or paste/upload this project.
3. Use `docker-compose.yml` at repo root.
4. Set environment variables from `.env.example` in Dokploy env settings (or create `.env`).
5. Deploy.

The app listens on container port `3000` and is mapped to host `3080`:

- URL: `http://10.117.66.20:3080`

## Required env

```env
POSTGRES_USER=asset
POSTGRES_PASSWORD=asset
POSTGRES_DB=asset_tracking
DATABASE_URL=postgresql://asset:asset@db:5432/asset_tracking
REDIS_URL=redis://redis:6379
JWT_SECRET=<long-random-secret-min-32-chars>
NEXTAUTH_SECRET=<long-random-secret-min-32-chars>
NEXTAUTH_URL=http://10.117.66.20:3080
NEXT_PUBLIC_APP_URL=http://10.117.66.20:3080
NODE_ENV=production
PHOTO_STORAGE=local
SEED_ON_START=0
```

## Routes

- `/` - Dashboard (home)
- `/assets` - Assets
- `/workorders` - Work orders
- `/storage` - File storage
- `/settings` - Settings
- `/login` - Login

## Storage


File uploads are stored in `public/uploads` and persisted via Docker volume `uploads_data`.
The `/storage` page provides upload/list/download/delete for stored files.
# tracking-dokploy
