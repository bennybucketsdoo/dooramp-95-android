# Dooramp ’95 for Android

Download **Dooramp-95-Launcher.apk** from [Releases](https://github.com/bennybucketsdoo/dooramp-95-android/releases). Android 8.0 or newer with an up-to-date Android System WebView is required. You can share the [latest APK](https://github.com/bennybucketsdoo/dooramp-95-android/releases/latest/download/Dooramp-95-Launcher.apk) directly with testers. No GitHub sign-in is needed to play.

## On your phone

1. Save the APK, open it from Downloads and tap **Install**. For a launcher update, leave the old app installed and open the new APK on the same device.
2. Open **Dooramp ’95** and tap **Play**. The game opens in landscape. Use Android Back to return to the launcher.
3. Tap **Versions** to see release notes, download a build and select it. Tap the version name above **Play** to switch among installed games. The selected game supplies the cover.
4. Under **Settings**, choose whether to show development builds, share compatible controls and sound across versions, or download new games automatically. Saves stay on the device and are separate for each build. Uninstalling the app or clearing its data removes local progress.

Version 1.0.1 includes 50 catalog entries. The original playtest, v1.0.0, v1.1.0 and v2.0.0 are packaged for immediate offline play. Other catalog entries download on demand. Older games have an on-screen gamepad. Recent builds use their own touch controls. Use the same build on all devices for online matches.

## Updates

The app checks the public [game repository](https://github.com/bennybucketsdoo/dooramp-95) when the launcher opens and about every five minutes while its menu is active. It downloads newly tagged standalone games, including alphas and betas, without changing the selected build. **Check now** performs a manual check. Stored games work offline. New tags need a complete game at `Play/Dooramp 95.html` or `Release/Dooramp 95.html`. New builds are checked against the tagged Git blob. Downloaded and packaged games are verified against their SHA-256 hashes before use.

**Auto-update launcher** is on by default. While the menu is open, the launcher checks this repository for newer stable releases tagged `android-vX.Y.Z`. It downloads the signed APK and checks its SHA-256 against GitHub's digest, the app identifier, the higher version code and its signing certificate. Android controls installation. You may be asked to grant Dooramp permission to install its own updates or confirm an update. You can decline, keep playing, and update later from **Settings**. If Android closes the app after an update, reopen Dooramp. Leave it installed to keep your device's saves.

Game downloads and launcher updates have separate switches. Automatic checks run in the launcher, never during a match or while the app is closed. A download that finishes mid-game will wait to install until you exit to the menu.

## Build on Windows

The checked-in assets are sufficient to build. Use PowerShell 7, a JDK with Java 8 source support, Android SDK Platform 36 and SDK Build Tools 36.0.0. Set `JAVA_HOME` to the JDK and `ANDROID_HOME` to the SDK, then run from this repository.

```powershell
./build.ps1
```

You can also pass `-Sdk` with an explicit SDK directory. The verified APK and its SHA-256 file are written under `dist/`. The build script uses AAPT2, javac, D8, zipalign and apksigner. For a release, increment both version fields in AndroidManifest.xml and sign with the same key. Create a stable GitHub Release here with a matching tag such as `android-v1.0.1` and attach `Dooramp-95-Launcher.apk` without renaming it. Check GitHub’s asset digest against the generated SHA-256 file. Keep draft test releases private. The initial build creates signing material under `%LOCALAPPDATA%\Dooramp95\AndroidSigning` outside the project. Keep the keystore and its password private. Windows protects the saved password for the current account on this computer. Preserve access to the key and password for all future updates.

## Development and testing

Use Node.js 22 or newer to run the settings and packaged-asset tests.

```powershell
node --test tests/settings.mjs tests/catalog.mjs
```

The optional touch tests need Playwright Core, Google Chrome and a local clone of the game with tags. Set `CHROME_PATH` to override the Chrome executable.

```powershell
npm install --no-save --package-lock=false playwright-core@1.58.2
node tests/touch.mjs "../../Dooramp live 95"
```

To refresh the bundled catalog, use a full game clone with matching published tags and the Windows launcher’s historical game archive. The generator validates historical checksums and writes only the catalog and bundled game files. When changing the stable pack-in, update `Library.STABLE` and remove obsolete bundled games before building.

```powershell
node tools/catalog.mjs --game "../../Dooramp live 95" --windows "../../Dooramp 95 Launcher/Files"
```
