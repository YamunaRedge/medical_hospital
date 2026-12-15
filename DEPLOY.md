# NMH Render Deployment Guide

This guide covers the existing Render services for the GitHub repository
[`YamunaRedge/medical_hospital`](https://github.com/YamunaRedge/medical_hospital),
branch `yamuna`.

| Service | Public URL |
|---|---|
| `nmh-api` | <https://nmh-api-ymls.onrender.com> |
| `nmh-hospital` | <https://nmh-hospital.onrender.com> |
| `nmh-admin` | <https://nmh-admin.onrender.com/admin/login> |

For the Hospital service, set `API_PUBLIC_URL` to
`https://nmh-api-ymls.onrender.com`. The similarly named
`nmh-api-uggx.onrender.com` hostname is not assigned to the current API service
and returns 404. Render provides `RENDER=true` during builds, so also set
`PUBLIC_HOSPITAL_URL=https://nmh-hospital.onrender.com`; the Hospital build
requires this canonical URL.
On Render, Hospital images are served through the API rewrite without server-side
Next.js optimization, avoiding CPU-intensive transformations on the Free instance.

The Express API uses `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and
`DB_PASSWORD` when the individual database fields are complete. Keep these
values matched to the `nmh_app` database role. `MIGRATION_DATABASE_URL` is not
used as the API runtime connection.

## 1. Prepare and verify the source

1. Make code changes locally. Prefer a clean clone of the exact repository and
   branch:

   ```powershell
   git clone --branch yamuna https://github.com/YamunaRedge/medical_hospital.git
   Set-Location medical_hospital
   pnpm install --frozen-lockfile
   ```

2. Before updating an existing checkout, inspect its state and remotes:

   ```powershell
   git status --short
   git branch -vv
   git remote -v
   ```

   Preserve existing modifications and untracked files. Do not switch branches,
   reset, clean, or overwrite a dirty worktree. Use a separate clean clone if
   needed.

3. Confirm the GitHub remote URL is exactly the repository above and the
   deployment branch is `yamuna`. Do not rely on a local branch name alone.
   In the current shared checkout, the remote named `origin` points to a
   different repository (`hrithik-cloud/nmh`), and its local branch named
   `yamuna` is not the Render deployment branch. The intended remote there is
   named `medical-hospital`. Always verify the remote before fetch, push, or
   deploy:

   ```powershell
   git remote get-url <github-remote-name>
   git ls-remote <github-remote-name> refs/heads/yamuna
   git rev-parse HEAD
   ```

4. Run checks from the repository root. Do not run database migrations or
   seeds as part of a routine deployment.

   ```powershell
   pnpm --filter @nmh/api typecheck
   pnpm --filter @nmh/api test
   pnpm --filter @nmh/api build

   pnpm --filter @nmh/web-hospital typecheck
   pnpm --filter @nmh/web-hospital test
   pnpm --filter @nmh/web-hospital build

   pnpm --filter @nmh/portal-admin typecheck
   pnpm --filter @nmh/portal-admin test
   pnpm --filter @nmh/portal-admin build

   pnpm lint
   git diff --check
   ```

5. Review the complete status and staged diff. Stage only the intended files;
   avoid `git add -A` when unrelated or user-owned files are present.

   ```powershell
   git status --short
   git add <reviewed-file-1> <reviewed-file-2>
   git diff --cached --check
   git diff --cached --stat
   git diff --cached
   ```

6. Commit only after reviewing the staged changes, then push explicitly to
   `yamuna`. In a clean clone from the URL above, `origin` is the correct
   remote; in an existing checkout, substitute the remote name you verified:

   ```powershell
   git commit -m "Describe the deployment change"
   git push <verified-github-remote> HEAD:yamuna
   ```

   Never force-push. Confirm the new branch SHA with `git ls-remote` and
   compare it with `git rev-parse HEAD`.

## 2. Understand Render deployment behavior

The three existing services are manually configured from the repository root;
there is no `render.yaml`. In the Render Dashboard, inspect **each** service's
Settings before deploying:

- Repository: `YamunaRedge/medical_hospital`
- Branch: `yamuna`
- Plan: **Free**
- Build/start commands and environment configuration: leave unchanged unless a
  separately reviewed change is approved

Do not upgrade a service, change databases, add secrets to the repository, or
run migrations or seeds during deployment.

If **Auto-Deploy** is enabled, pushing a commit to the service's linked branch
starts a deployment automatically. Check the setting on all three services;
do not assume they have identical configuration.

For a manual deployment, open the service's **Deploys** page and choose
**Manual Deploy → Deploy latest commit**. Before confirming, verify the dialog
shows the expected latest commit from `yamuna`. Repeat for:

1. `nmh-api`
2. `nmh-hospital`
3. `nmh-admin`

Deploy the API first. Wait until it is **Live** and pass the API checks below
before deploying the Hospital and Admin services. Avoid **Clear build cache &
deploy** unless a stale build cache is specifically suspected. A manual deploy
of a specific commit can disable Auto-Deploy; review Render's current behavior
before choosing that option.

## 3. Monitor deployments

For each service, open **Deploys** and select the active deployment. Confirm:

- The deployed commit SHA is the intended `yamuna` SHA.
- Build and start logs completed without errors.
- The service status is **Live**.
- The service URL responds after deployment.

If a deployment fails, inspect its build logs first, then runtime logs. Confirm
the service is linked to the correct repository and branch and that its
existing environment configuration is intact. Do not paste environment values
or secrets into logs, issues, or this guide. Do not repeatedly redeploy without
understanding the failing step.

## 4. Verify public endpoints

Check the API:

```powershell
Invoke-WebRequest https://nmh-api-ymls.onrender.com/healthz
Invoke-WebRequest https://nmh-api-ymls.onrender.com/readyz
Invoke-WebRequest https://nmh-api-ymls.onrender.com/openapi.json
```

Check both localized Hospital pages and Admin login:

```powershell
Invoke-WebRequest https://nmh-hospital.onrender.com/en
Invoke-WebRequest https://nmh-hospital.onrender.com/te
Invoke-WebRequest https://nmh-admin.onrender.com/admin/login
```

For browser/API connectivity, check the browser Network panel for failed API
requests. Confirm API CORS allows the Hospital and Admin origins. Confirm
images load in the browser Network panel; a known static asset check is:

```powershell
Invoke-WebRequest https://nmh-hospital.onrender.com/logo.png
```

An idle Free service can take time to wake up. Retry verification after its
first request, then confirm **Live** and inspect logs if errors persist.

## 5. Roll back safely

If a service is unhealthy after deployment, use its **Deploys** page to roll
back to a recent known-good deployment. Verify the service URL and health
checks again. A dashboard rollback disables Auto-Deploy for that service;
re-enable it only after the underlying issue is fixed and the branch/commit
configuration is verified. Render Free retains only a limited number of recent
rollback artifacts, so confirm the target is available.

A code rollback does not roll back database changes. This guide's routine
deployment does not run migrations or seeds; handle any separately approved
schema work with a reviewed backup and migration plan.

## 6. Render Free-tier limitations

Keep all three services on the **Free** plan. Render Free web services:

- Spin down after 15 minutes without inbound traffic; waking can take about a
  minute.
- Share 750 Free instance hours per workspace per calendar month.
- Have ephemeral filesystems; local uploads/files can be lost on restart,
  spin-down, or redeploy. Do not treat local storage as persistent.
- Can restart at any time and do not support multiple instances, persistent
  disks, or dashboard/SSH shell access.
- Count against workspace bandwidth and build-pipeline usage limits.

If a Free Render Postgres database is used, current Render documentation
describes a 1 GB limit and expiration 30 days after creation. Check the
Dashboard for the actual database status; do not create, upgrade, or modify a
database as part of these deployment steps.

See Render's current documentation for [Free instance limits](https://render.com/docs/free),
[automatic and manual deploys](https://render.com/docs/deploys), and
[rollbacks](https://render.com/docs/rollbacks).
