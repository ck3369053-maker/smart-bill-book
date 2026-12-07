# SMART BILL BOOK — Google Play Store Release Guide

This repository now includes:
- **Release AAB Signing Config** in `android/app/build.gradle.kts`
- **GitHub Actions Play Store Release Workflow** in `.github/workflows/build-release-aab.yml`
- **Privacy Policy Page** in `public/privacy-policy.html`
- **AdMob Verification File** in `public/app-ads.txt`

---

## Step 1: Generate Your Permanent Release Keystore (One-Time Only)

Run this command **once** on your computer (with Java 17+ installed). Choose strong passwords and **back up the `.jks` file and passwords safely** — never commit `.jks` to GitHub!

```bash
keytool -genkeypair -v \
  -keystore smartbillbook-release.jks \
  -alias smartbillbook \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

Convert the `.jks` file to Base64 so it can be stored safely in GitHub Secrets:

**On Linux / macOS:**
```bash
base64 -w 0 smartbillbook-release.jks > keystore_base64.txt
```
*(On macOS use `base64 -i smartbillbook-release.jks | tr -d '\n' > keystore_base64.txt`)*

**On Windows (PowerShell):**
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("smartbillbook-release.jks")) | Set-Content -NoNewline keystore_base64.txt
```

---

## Step 2: Add 4 Secrets in GitHub Repository

Open your GitHub repository -> **Settings** -> **Secrets and variables** -> **Actions** -> **New repository secret**, and add these exact 4 secrets:

1. `RELEASE_KEYSTORE_BASE64` — full single-line content of `keystore_base64.txt`
2. `RELEASE_KEYSTORE_PASSWORD` — keystore password you set in Step 1
3. `RELEASE_KEY_ALIAS` — `smartbillbook` (or the alias you chose in Step 1)
4. `RELEASE_KEY_PASSWORD` — key password you set in Step 1

*(After saving the secret, delete `keystore_base64.txt` and keep `smartbillbook-release.jks` backed up safely offline / Google Drive.)*

---

## Step 3: Build Signed Release `.aab` on GitHub Actions

1. Open GitHub -> **Actions** -> select **Build Play Store Release AAB**.
2. Click **Run workflow**.
3. Enter `version_code` (start with `1`, increase to `2`, `3`, ... for every future Play Store update) and `version_name` (e.g. `1.0.0`).
4. Wait ~2 minutes -> open the completed run -> download the artifact `smart-bill-book-release-aab-...` containing **`app-release.aab`**.

---

## Step 4: Host Privacy Policy & `app-ads.txt`

Both files are already ready inside `public/`:
- `public/privacy-policy.html` -> paste its live URL in Google Play Console (**App Content > Privacy Policy**).
- `public/app-ads.txt` -> host at the root of your developer website (`https://your-domain.com/app-ads.txt`) and set that domain in Play Console **Store Settings > Website** so Google AdMob verifies your app.

---

## Step 5: Upload to Google Play Console

1. Create app **SMART BILL BOOK** in Google Play Console.
2. Fill **Store Listing** (Icon `512x512`, Feature Graphic `1024x500`, Screenshots, Descriptions).
3. Complete **App Content** declarations:
   - Privacy Policy URL
   - Ads: **Yes, my app contains ads**
   - Advertising ID: **Yes** (used for Advertising / Marketing via Google AdMob)
   - Target Audience: **18+** (Business utility)
   - Data Safety: Local on-device billing storage + AdMob Device IDs + optional Firebase backup
4. Upload **`app-release.aab`** under **Testing > Closed testing** (12 testers for 14 days on new personal accounts) and then promote to **Production**.
