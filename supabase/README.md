# Supabase Setup & Architecture Guide — The Second Brain

This directory contains the database migration scripts, CLI configuration, and architecture definitions for integrating Supabase into The Second Brain.

---

## 1. Directory Structure

```
supabase/
├── config.jsonc              # Supabase CLI configuration
├── migrations/               # Version-controlled SQL migrations
│   └── 20261129000000_initial_schema.sql
└── README.md                 # CLI & project linking documentation
```

---

## 2. Linking Local Development to Remote Supabase

### Prerequisites
1. Ensure the Supabase CLI is available (installed locally as a dev dependency).
2. Log in to your Supabase account:
   ```bash
   npx supabase login
   ```
   This generates a secure access token stored in your user profile (never in the repository).

### Linking to Remote Project
Find your Project Reference ID from your remote Supabase Project Settings (`https://supabase.com/dashboard/project/<PROJECT_REF>/settings/general`).

Link your project:
```bash
npx supabase link --project-ref <YOUR_PROJECT_REF>
```
You will be prompted for your database password.

---

## 3. Database Migrations

### Applying Migrations to Remote Project
Once linked, apply the initial schema migration safely to your remote Supabase project:
```bash
npx supabase db push
```

### Local Development (Optional)
If you have Docker installed and want to run Supabase locally:
```bash
# Start local containers (PostgreSQL, GoTrue, PostgREST, Studio)
npx supabase start

# Apply pending migrations locally
npx supabase migration up

# Stop local containers
npx supabase stop
```

### Creating New Migrations
To create a new incremental migration in the future:
```bash
npx supabase migration new my_migration_name
```
This generates a new timestamped SQL file under `supabase/migrations/`.

---

## 4. Environment Variables & Security Rules

- **Frontend Client (`.env.local`)**:
  - `VITE_SUPABASE_URL`: Your Supabase Project URL (`https://<project-ref>.supabase.co`).
  - `VITE_SUPABASE_PUBLISHABLE_KEY`: Your Supabase anon / publishable key.
- **NEVER** expose the Supabase `service_role` secret key in any client-side bundle or commit it to Git.
- `.env.local` is strictly ignored by Git. Refer to `.env.example` for public template variables.
- All private tables have **Row Level Security (RLS)** strictly enforced.
