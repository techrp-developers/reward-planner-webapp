# Employee Web App release: deployment, 2026-12-01

This release removes the leaked employee-37 access token (audit item C1) from the live site. It replaces the whole `/employee-login/` folder, because extracting over the old folder would leave the old bundle (`assets/index-BdBwPQ39.js`), which contains the token, still downloadable.

## Package

| | |
|---|---|
| File | `release/employee-login-2026-12-01.zip` (in the project folder, not tracked by git) |
| Size | 52,090,539 bytes |
| SHA-256 | `24339cf77f2ecc48d28fd27b8cfcd740077bba0fb0ce257a0f85131d7d638a15` |
| Contents | 298 files: `index.html`, `.htaccess`, `assets/` (hashed JS/CSS/images), favicons and logos. These are the files at the top level of the ZIP, with no wrapping folder. |
| Entry script | `assets/index-TWHkigEt.js` (the live site currently loads `assets/index-BdBwPQ39.js`) |
| Base path | `/employee-login/`, set in `vite.config.ts`; the router uses the same value |
| API | `https://rewardplanners.com/api/crm`; images from `https://cdn.rewardplanners.com` |

### Checks run on this package

| Check | Result |
|---|---|
| `npm run check:secrets` | PASS (no token-shaped values in any project file) |
| TypeScript (`tsc --noEmit`, `tsconfig.services.json`) | 0 errors |
| Unit tests | 70/70 pass |
| Production build | Pass |
| Mocked browser suites run against the built bundle (auth, employee isolation, cart variants and notes, shopping payment, wishlist, profile navigation) | All pass (12, 8, 7, 12, 9, 5) |
| Leaked token in the ZIP (exact match) | 0 files |
| Any JWT-shaped value in the ZIP | 0 files |
| Source maps in the ZIP | None |
| API keys or private keys in the ZIP | None found |
| ZIP integrity | OK; forward-slash paths; identical to `dist/` |

The browser suites mock every API call. No live sign-in, payment, cart or order was performed. This package has not been tested against the live backend.

### `.htaccess` (included)

The `.htaccess` sits inside the `employee-login` folder, so it affects only `/employee-login/`. The main website and other apps keep their own rules.

What it does:
- Existing files are served as they are.
- A missing `assets/…` file returns a real 404, so a deleted old bundle cannot come back as HTML.
- Every other path is sent to `index.html`, so deep links and page refreshes work.
- `index.html` gets `Cache-Control: no-cache`, so browsers pick up new releases immediately.
- Directory listings are turned off.

## Before you start

1. **Confirm the backend revoked the token.** Ask for the method (deny-list, token-version bump or signing-secret rotation). It can't be checked from the frontend without using the token.
2. **Find the app folder.** In cPanel → File Manager, turn on *Settings → Show Hidden Files*. Find the folder that contains `assets/index-BdBwPQ39.js`. Usually this is `public_html/employee-login/`. Below it is called **`<APP>`**; its parent is **`<WEBROOT>`**.
3. **Check the current `.htaccess`.** Open `<APP>/.htaccess` if it exists and save a copy of its text. If it contains anything other than single-page-app fallback rules (for example redirects, password protection or headers), stop and compare it with the new file first.
4. **Pick a quiet time.** Users with the app open may need to refresh once after the swap.

## 1. Back up (outside the web root)

1. In File Manager, select `<APP>` and choose **Compress** → *Zip Archive*. Name it `employee-login-backup-2026-12-01.zip`.
2. **Move** that ZIP out of `<WEBROOT>`, for example to `/home/<cpanel-user>/backups/`.
   - Don't leave the backup inside `public_html`. It contains the old bundle, which would then be publicly downloadable again.
3. Download a copy to your computer as well.

## 2. Upload

1. Upload `employee-login-2026-12-01.zip` to your home folder, outside `public_html`, for example `/home/<cpanel-user>/`.
2. Check that the size shows 52,090,539 bytes. If cPanel *Terminal* is available, you can also check the checksum:
   ```
   sha256sum ~/employee-login-2026-12-01.zip
   # expect 24339cf77f2ecc48d28fd27b8cfcd740077bba0fb0ce257a0f85131d7d638a15
   ```

## 3. Extract and swap

1. Create an empty folder `<WEBROOT>/employee-login_new`.
2. Select the uploaded ZIP → **Extract** → target `<WEBROOT>/employee-login_new`.
3. Open `employee-login_new`. Check that `index.html`, `.htaccess` (hidden) and `assets/` are directly inside it, not in a nested folder.
4. Swap the folders, one right after the other:
   - rename `<APP>` (`employee-login`) → `employee-login_old`;
   - rename `employee-login_new` → `employee-login`.
5. Do the checks in step 5 now. When they pass, **delete `employee-login_old`**. While it exists, the old bundle is still public at `/employee-login_old/`. The backup ZIP from step 1 is your rollback copy.

Terminal equivalent, adjusting the paths:
```
cd ~/public_html
mkdir employee-login_new && unzip -q ~/employee-login-2026-12-01.zip -d employee-login_new
ls -a employee-login_new            # expect .htaccess  assets  index.html ...
mv employee-login employee-login_old && mv employee-login_new employee-login
# after step 5 passes:
rm -rf employee-login_old
```

## 4. Purge the Cloudflare cache

Cloudflare is in front of the site and currently serves the old bundle from its cache (`cf-cache-status: HIT`, `max-age=14400`). Without a purge it can stay downloadable for up to 4 hours after the file is deleted.

In Cloudflare → *Caching → Configuration → Purge Cache → Custom Purge*, purge these URLs:
```
https://rewardplanners.com/employee-login/assets/index-BdBwPQ39.js
https://rewardplanners.com/employee-login/
https://rewardplanners.com/employee-login/index.html
```
Use *Purge Everything* only if custom purge isn't available; it briefly slows the main site while the cache refills.

## 5. Verify, without displaying the token

From the project folder, run:
```
node scripts/check-live-bundle-token.mjs
```
The script makes only read-only GET requests with no credentials. It:
- downloads `index.html` and every JS/CSS file the app can load;
- compares each JWT-shaped value against the leaked token's SHA-256 fingerprint, so the token itself is not in the script;
- prints only file names and results, never a value.

A successful run looks like this:
```
Scanned … files reachable from index.html (entry: assets/index-TWHkigEt.js)
Old leaked bundle assets/index-BdBwPQ39.js: HTTP 404
PASS the leaked token is not in any file the current app loads
```
- If it reports `STILL contains the leaked token`, either the old folder wasn't fully replaced or Cloudflare still has it cached; repeat steps 3.5 and 4.
- Run it today, before deploying, and it fails. That is expected: it shows the current state.

Manual checks:
- In a private window, open `https://rewardplanners.com/employee-login/`. The sign-in page should load, and DevTools → Network should show `index-TWHkigEt.js`.
- Sign in with OTP using your own account. Open `…/employee-login/games/leaderboard` directly and refresh it; it should load the app, not a 404.
- `https://rewardplanners.com/employee-login/assets/index-BdBwPQ39.js` should return 404.
- The main website `https://rewardplanners.com/` and `https://rewardplanners.com/api/crm/api-docs/` should be unaffected.

If the app returns **500 Internal Server Error**, the host doesn't allow `Options` in `.htaccess`. Delete the line `Options -Indexes` from `<APP>/.htaccess` and reload.

## 6. Rollback (only for an outage)

Rolling back puts the old bundle back online. The token inside it is revoked, but it is still exposed. Fix forward if you can, and roll back only if the new release is unusable.

1. Rename `employee-login` → `employee-login_failed`.
2. Restore the previous version:
   - if `employee-login_old` still exists, rename it back to `employee-login`;
   - otherwise create `employee-login` and extract `backups/employee-login-backup-2026-12-01.zip` into it. Check whether that ZIP's top level is `employee-login/`; if it is, extract into `<WEBROOT>` instead.
3. Purge the same Cloudflare URLs as in step 4.
4. Check that the site loads, then delete `employee-login_failed`.
5. Plan a new release as soon as possible so the old bundle comes down again.

## After deployment

- Keep the backup ZIP outside the web root until the new release is confirmed. After that, consider deleting it, since it contains the revoked token.
- Still open from C1: shorten access-token lifetimes (the leaked token was valid for 365 days), and decide whether to purge the token from git history. It is still in the history of `origin/main` and `origin/pradip-code`.
