# Releasing to the Chrome Web Store

The release workflow uploads a **draft** to the Chrome Web Store (API v2). It never publishes.
You submit the draft for review manually in the Developer Dashboard.

Authentication is keyless: GitHub Actions exchanges its OIDC token for a short-lived Google access
token through Workload Identity Federation (WIF). No secrets are stored in GitHub.

## (a) One-time prerequisites

1. Enable **2-step verification** on the Google account that owns the Chrome Web Store publisher.
2. **Upload the first version manually** in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole)
   (the API cannot create items): run `npm run build`, then upload `dist/tabula-rasa-<version>.zip`.
3. Complete the **Store listing** and **Privacy** tabs. The Privacy tab needs a justification for each
   permission in `manifest.json`:
   - `tabs`, `tabGroups`, `sessions`: list, group, close, and restore the user's tabs.
   - `storage`: local settings, sessions, snoozes, analytics.
   - `alarms`: scheduled auto-clean, snooze wake-ups, snapshots.
   - `contextMenus`: right-click actions.
   - `webNavigation`: detect navigation to track tab activity.
   - `scripting`: run page helpers in tabs (only where the user grants access).
   - `system.memory`: show memory usage and drive hibernation decisions.
   - `idle`: detect user inactivity for automation.
   - `notifications`: notify about snoozed tabs and automation results.
   - `favicon`: show tab favicons from Chrome's local cache.
   - `optional_host_permissions` (`<all_urls>`): requested at runtime only, for features the user enables.

   Also declare that no data leaves the device (see AGENTS.md privacy rules).
4. Find your IDs:
   - **publisherId**: Dashboard, Publisher, Settings.
   - **itemId** (extension ID, 32 characters): Dashboard, open the item, Package tab.

## (b) Google Cloud setup

Replace `PROJECT_ID`, `PROJECT_NUMBER`, and the names as you like. Run in a terminal with `gcloud`
authenticated.

```sh
export PROJECT_ID=tabula-rasa-release
export SA_NAME=cws-uploader
export POOL=github
export PROVIDER=github-actions
export REPO=schiste/tabula-rasa

gcloud projects create "$PROJECT_ID"
gcloud config set project "$PROJECT_ID"
gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')

# Service account (no IAM roles needed for the Chrome Web Store)
gcloud iam service-accounts create "$SA_NAME" --display-name="Chrome Web Store uploader"
export SA_EMAIL="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"

# Workload Identity Pool + GitHub OIDC provider, locked to this repository
gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
  --location=global --workload-identity-pool="$POOL" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='$REPO'"

# Let the GitHub repo impersonate the service account
gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository/$REPO"
```

`roles/iam.workloadIdentityUser` is the only binding needed: per the
google-github-actions/auth README, it is what allows the pool to generate OAuth
access tokens (`token_format: access_token`) for the service account. Do **not**
grant the service account `roles/iam.serviceAccountTokenCreator` on itself; that is
only required for the JSON-key alternative (section g).

Values for GitHub (section d):

```sh
echo "GCP_SERVICE_ACCOUNT=$SA_EMAIL"
gcloud iam workload-identity-pools providers describe "$PROVIDER" \
  --location=global --workload-identity-pool="$POOL" --format='value(name)'   # GCP_WIF_PROVIDER
```

New pools, providers and IAM bindings can take up to 5 minutes to propagate; an
auth failure right after setup is usually just that. If your organization enforces
extra policies (e.g. billing on new projects), apply them first. Reference:
[google-github-actions/auth README](https://github.com/google-github-actions/auth)
("Workload Identity Federation through a Service Account").

## (c) Register the service account in the Chrome Web Store

Dashboard, **Account** section: add the service account email (`$SA_EMAIL`). Only one service account
per publisher is allowed.

## (d) GitHub configuration

Repository Settings, Environments: create **`chrome-web-store`**. Optionally add required reviewers
so every release needs approval. Add these **variables** to that environment (not secrets; WIF is keyless):

| Variable | Value |
| --- | --- |
| `GCP_WIF_PROVIDER` | `projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL/providers/PROVIDER` |
| `GCP_SERVICE_ACCOUNT` | `cws-uploader@PROJECT_ID.iam.gserviceaccount.com` |
| `CWS_PUBLISHER_ID` | from the Dashboard (a) |
| `CWS_EXTENSION_ID` | the 32-character extension ID (a) |

## (e) Release flow

```sh
npm run version:bump -- 0.3.0     # updates manifest.json (and package.json if it has a version)
git commit -am "release: 0.3.0"
git tag v0.3.0 && git push && git push --tags
```

The workflow runs all checks, verifies the tag matches the manifest version, builds the zip (attached
as a workflow artifact), and uploads a draft. Then open the Developer Dashboard, review the draft, and
**submit for review** yourself.

Locally: `npm run build` creates `dist/tabula-rasa-<version>.zip`.

## (f) Test with a dry run

Actions, Release, Run workflow, keep `dry_run` checked (default). It runs the checks, builds the zip
and validates the upload inputs, with no authentication and no network upload. Uncheck `dry_run` to
do a real draft upload from the chosen ref (the version must still be higher than the one in the Store).

Locally: `node scripts/cws-upload.js --dry-run dist/*.zip` (needs fake `CWS_*` env vars).

## (g) Troubleshooting

- **Version must increase**: the upload fails if the manifest version is not higher than the latest
  uploaded or published one. Bump and tag again.
- **Visibility changed in the Dashboard**: if you changed visibility or distribution in the Dashboard,
  publish once manually before the API will accept new drafts.
- **"API cannot create items"**: the first version must be uploaded manually (a).
- **403 / permission errors**: check the service account email is registered under Dashboard, Account,
  and the 2-step verification requirement.
- **Auth step fails**: re-check `GCP_WIF_PROVIDER`, the attribute condition (repository name), and the
  bindings in (b).
- **Alternative (less secure)**: instead of WIF, create a service-account JSON key and pass it to
  `google-github-actions/auth` via `credentials_json` from a GitHub secret. Long-lived keys can leak;
  prefer WIF.
