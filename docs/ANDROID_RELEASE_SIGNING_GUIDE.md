# Android Release Signing & Staging Guide

Plain-language guide for the project owner to prepare **NurseAI** (`com.kshitij.nurseai`) for staging and Google Play production releases.

> **Security rule:** Never commit keystores (`*.jks`, `*.keystore`), service account JSONs, or passwords to Git. `.gitignore` already excludes `*.jks`, `*.key`, `*.p8`, `*.p12`, `.env`, and `/android`.

---

## 1. Current Release Blockers in Native Config

1. **Debug signing on release builds (`android/app/build.gradle:115`)**
   - `buildTypes.release.signingConfig` currently points to `signingConfigs.debug` (using `debug.keystore` / password `'android'`).
   - Google Play will reject any AAB/APK signed with a debug key.
2. **R8 minification and resource shrinking are disabled by default**
   - In `android/app/build.gradle:69` and `:116-118`, both `enableMinifyInReleaseBuilds` (`android.enableMinifyInReleaseBuilds`) and `shrinkResources` (`android.enableShrinkResourcesInReleaseBuilds`) default to `false`, and neither property is set to `true` in `android/gradle.properties`.
   - Before a production release, enable them in `android/gradle.properties` (or via an Expo config plugin since `/android` is gitignored/generated) and test the release build thoroughly to confirm ProGuard/R8 does not strip required reflection classes:
     ```properties
     android.enableMinifyInReleaseBuilds=true
     android.enableShrinkResourcesInReleaseBuilds=true
     ```
3. **Generated native folder out of sync with `app.json`**
   - `app.json` now sets `android.allowBackup: false` and `android.blockedPermissions` for five unused permissions (`RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW`).
   - Because `/android` is gitignored and generated, the local `android/app/src/main/AndroidManifest.xml` still shows `allowBackup="true"` and those permissions until regenerated.
   - Run `npx expo prebuild --platform android` before local Gradle builds (EAS Build runs prebuild automatically).

---

## 2. Creating & Managing a Production Upload Keystore

You have two supported options. **Option A (EAS Managed Credentials)** is strongly recommended for solo owners because it keeps keystore files and passwords off your local machine and out of Git.

### Option A: EAS Managed Credentials (Recommended)

1. Install/authenticate EAS CLI locally (`npx eas-cli login`).
2. Run a staging internal APK build first (uses the `staging` profile in `eas.json`):
   ```bash
   npx eas-cli build --platform android --profile staging
   ```
   Set the non-secret staging backend URL in EAS Environment Variables (do **not** hardcode secrets in `eas.json` or `EXPO_PUBLIC_*` variables):
   - `EXPO_PUBLIC_API_URL` → your isolated staging backend URL (see `.env.staging.example`).
3. For a production build, let EAS generate and store the upload keystore securely:
   ```bash
   npx eas-cli build --platform android --profile production
   ```
   When prompted, allow EAS to generate a new Android Keystore.
4. Keep an encrypted offline backup of your credentials via:
   ```bash
   npx eas-cli credentials --platform android
   ```
   Store the backup in a password manager or encrypted vault — never in the repository.

### Option B: Local Gradle Upload Keystore (Advanced / Local Builds)

Use this only if you are building locally with `./gradlew bundleRelease`.

1. Generate an upload keystore **outside** the repository (for example, in `%USERPROFILE%\keystores\nurseai-upload.jks`):
   ```bash
   keytool -genkeypair -v -storetype PKCS12 \
     -keystore nurseai-upload.jks \
     -alias nurseai-upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Store the keystore path, alias, and passwords in your user-level `~/.gradle/gradle.properties` (or CI secret environment variables) — **never** inside the repo's `android/gradle.properties` or `build.gradle`:
   ```properties
   NURSEAI_UPLOAD_STORE_FILE=/absolute/path/outside/repo/nurseai-upload.jks
   NURSEAI_UPLOAD_KEY_ALIAS=nurseai-upload
   NURSEAI_UPLOAD_STORE_PASSWORD=<strong-password>
   NURSEAI_UPLOAD_KEY_PASSWORD=<strong-password>
   ```
3. In `android/app/build.gradle`, configure a `release` block inside `signingConfigs` that reads those Gradle properties (with no hardcoded fallback passwords), and point `buildTypes.release.signingConfig` to `signingConfigs.release` when those properties are supplied (remembering that `/android` is regenerated on `expo prebuild`, so persist custom native changes via an Expo config plugin if building locally long-term).
4. Back up the `.jks` file and passwords in a password manager. Enable **Google Play App Signing** so Play holds the app signing key and you can reset an upload key if lost.

---

## 3. Staging Build Profile (`eas.json`)

The `staging` profile in `eas.json` is configured for internal testing:
- `distribution`: `"internal"`
- `android.buildType`: `"apk"` (easy sideload testing; change to `"app-bundle"` only if uploading to Play Internal Testing)
- Non-secret `env`: `APP_ENV: "staging"`, `NODE_ENV: "production"`

Configure `EXPO_PUBLIC_API_URL` in your EAS environment or local `.env` (copied from `.env.staging.example`). Never place API keys, Firebase service accounts, or signing passwords in `eas.json` or any `EXPO_PUBLIC_*` variable.

---

## 4. Remaining External Release Gates

These gates cannot be completed by automated coding agents and must be cleared before a production release:

| Gate ID | Area | Status | What the Owner Must Do |
| --- | --- | --- | --- |
| `B-007` | Rendered RN UI Tests | BLOCKED | Approve installing `@testing-library/react-native` so rendered component/E2E tests can run in Jest. |
| `B-008` | Staging Firebase & Rules Emulator | BLOCKED | Provision staging `FIREBASE_PROJECT_ID` / `FIREBASE_SERVICE_ACCOUNT` (kept outside Git) and install Java runtime locally so `npm run test:rules` can execute against the Firestore emulator. |
| `B-009` | Physical Android Device QA | BLOCKED | Connect a physical Android device with `adb`, install the `staging` APK, and verify login, offline/error states, keyboard resize, dark mode, permissions, and AskAI/Quiz flows. |
| `B-010` | Qualified Human Clinical Review | BLOCKED | Have qualified human clinical reviewers review and approve the 26 PubMed chunks, 227 questions, and 6 CPD modules (0 auto-published items). |
| `TD-M10-01` | Distributed Rate Limiting | BLOCKED | Provision Upstash Redis credentials (stored as backend server secrets) if deploying multiple backend instances in production. |

---

## 5. Pre-Release Checklist

- [ ] `app.json` and `eas.json` pass JSON validation (`node -e "JSON.parse(...)"`).
- [ ] `npx expo prebuild --platform android` regenerates `AndroidManifest.xml` with `allowBackup="false"` and without the 5 blocked permissions.
- [ ] Production build uses a real upload keystore (never `signingConfigs.debug`).
- [ ] R8 minify & resource shrinking enabled and smoke-tested on a release build.
- [ ] External gates `B-007`, `B-008`, `B-009`, `B-010`, and `TD-M10-01` resolved or formally risk-accepted by the owner.
- [ ] `git status` confirms no `.jks`, `.keystore`, `.env`, or service account files are staged or committed.
