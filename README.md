<div align="center">

<img src="public/logo.png" width="128" alt="Popcorn-Time Logo" />

# Popcorn-Time

**Cross-platform cinema streaming, discovery, and library app for Web, iOS PWA, Android TV, Android Mobile, Windows, macOS, and Linux.**

[![Live Web App](https://img.shields.io/badge/Web%20App-Launch%20Now-e50914?style=for-the-badge&logo=googlechrome&logoColor=white)](https://gyuv.github.io/Popcorn-Time/)
[![GitHub Release](https://img.shields.io/github/v/release/gyuv/Popcorn-Time?style=for-the-badge&label=Latest%20Release&color=1f2937)](https://github.com/gyuv/Popcorn-Time/releases/latest)
[![Build All Platforms](https://img.shields.io/github/actions/workflow/status/gyuv/Popcorn-Time/build.yml?branch=main&style=for-the-badge&label=CI%20Builds)](https://github.com/gyuv/Popcorn-Time/actions/workflows/build.yml)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL%203.0-blue?style=for-the-badge)](LICENSE)

<br/>

[Downloads & Releases](#-downloads--releases) •
[Android TV](#-install-on-android-tv-with-downloader) •
[Platform Showcase](#-platform-showcase) •
[Key Features](#-key-features) •
[iOS Web App](#-ios-web-app-pwa) •
[Build from Source](#-build-from-source)

</div>

---

## 📦 Downloads & Releases

All platform installers and APKs are built automatically via [GitHub Actions](.github/workflows/build.yml) and published to **[GitHub Releases](https://github.com/gyuv/Popcorn-Time/releases/latest)**.

| Platform | Package / Format | Where to Get It |
| :--- | :--- | :--- |
| **Website (Desktop & Mobile)** | Live Web App | **[Open Web App](https://gyuv.github.io/Popcorn-Time/)** *(auto-deployed from `main`)* |
| **iOS (iPhone & iPad)** | Safari Full-Screen PWA | Open **[Web App](https://gyuv.github.io/Popcorn-Time/)** in Safari → **Share** → **Add to Home Screen** |
| **iOS app (sideload)** | `popcorn-time-ios.ipa` | **[Download IPA](https://github.com/gyuv/Popcorn-Time/releases/latest/download/popcorn-time-ios.ipa)**, then install it with AltStore, SideStore or Sideloadly *(see [iOS app](#-ios-app-ipa))* |
| **Android TV** | `popcorn-time-tv.apk` | **[Download TV APK](https://gyuv.github.io/Popcorn-Time/tv.apk)**, or enter `gyuv.github.io/Popcorn-Time/tv.apk` in the **Downloader** app on your TV |
| **Android Mobile** | `popcorn-time-mobile.apk` | **[Download Mobile APK](https://github.com/gyuv/Popcorn-Time/releases/latest/download/popcorn-time-mobile.apk)** |
| **macOS (Apple Silicon & Intel)** | Universal `.dmg` | **[Download from Releases](https://github.com/gyuv/Popcorn-Time/releases/latest)** |
| **Windows** | NSIS Setup `.exe` | **[Download from Releases](https://github.com/gyuv/Popcorn-Time/releases/latest)** |
| **Linux** | Last built for v2.8.0 | **[Download v2.8.0](https://github.com/gyuv/Popcorn-Time/releases/tag/v2.8.0)**, or [build from source](#-build-from-source) |

> **Tip:** Looking for older builds or checksums? Browse every release asset directly on the **[Releases page](https://github.com/gyuv/Popcorn-Time/releases)**.

---

## 📺 Install on Android TV with Downloader

<div align="center">

<a href="https://gyuv.github.io/Popcorn-Time/tv.apk"><img src="screenshots/downloader.png" width="92%" alt="Type gyuv.github.io/Popcorn-Time/tv.apk in the Downloader app on your TV" /></a>

### `gyuv.github.io/Popcorn-Time/tv.apk`

**Starts the download directly. No sign-in, no GitHub page, always the newest version.**

[![Download the TV app](https://img.shields.io/badge/Download-TV%20App-ffbf47?style=for-the-badge&logo=androidtv&logoColor=black&labelColor=faf9f7)](https://gyuv.github.io/Popcorn-Time/tv.apk)

</div>

| Step | On your TV |
| :---: | :--- |
| **1** | Install **Downloader by AFTVnews** from the TV's app store. |
| **2** | Open it and type `gyuv.github.io/Popcorn-Time/tv.apk`, then press **Go**. |
| **3** | If the TV asks, allow Downloader to install unknown apps. |
| **4** | Press **Install**, then **Open**. |

**Updates:** the app tells you when a new version is out and downloads it itself, so you only need Downloader once.

---

## 📸 Platform Showcase

### 🌐 Website & Desktop App (Windows · macOS · Linux)

Full-bleed cinema interface with an auto-advancing hero reel, mood and tool tiles, genre/language/rating filters, side-scrolling shelves (3D carousel and grid optional), collection chains, cast explorers, and keyboard shortcuts.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/platform-web-desktop.png" alt="Popcorn-Time Web and Desktop Home Screen" /><br/>
      <sub><b>Home & Hero Spotlight</b> — Trending carousel, quick language chips, and Latest Movies</sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/platform-web-detail.png" alt="Popcorn-Time Movie Detail Page" /><br/>
      <sub><b>Title Detail & Collections</b> — Trailers, cast bios, audio selection, watchlist & franchises</sub>
    </td>
  </tr>
</table>

<details>
<summary><b>More Desktop Views (Series, Anime, Offline Downloads & Themes)</b></summary>
<br/>
<table>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/series.png" alt="Series Seasons and Episode Browser" /><br/>
      <sub><b>Series & Episode Tracking</b> — Season selector, progress bars, and autoplay next</sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/anime.png" alt="Anime Mode and HiAnime Streaming" /><br/>
      <sub><b>Anime Mode</b> — Sub/Dub switching, intro skip, and HiAnime HLS streaming</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/download.png" alt="Desktop Offline Download Manager" /><br/>
      <sub><b>Desktop Offline Downloads</b> — Save streams locally via yt-dlp & ffmpeg</sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/subs.png" alt="Subtitle Configuration and Wyzie Search" /><br/>
      <sub><b>Subtitles & Personalization</b> — Wyzie/SubDL lookup, custom themes, and accent colors</sub>
    </td>
  </tr>
</table>
</details>

---

### 📺 Android TV (10-Foot Cinema UI)

Purpose-built for TV screens and D-pad remotes (`com.popcorntime.streambert`) with pill top navigation, spatial focus highlights, smooth Back-to-title scroll restoration, remote media keys, and ad-blocked native WebView playback with working subtitle/audio/quality controls.

<div align="center">
  <img src="screenshots/platform-android-tv.png" width="92%" alt="Popcorn-Time Android TV 10-Foot UI" />
  <br/>
  <sub><b>Android TV Cinema Mode</b> — D-pad spatial navigation, spotlight carousel, upcoming episode tracker, and TV Preferences</sub>
</div>

---

### 📱 Android Mobile APK & iOS Web App (PWA)

Touch-first portrait browsing with bottom navigation, smooth full-screen landscape rotation during playback, external player handoff (VLC / MX Player on Android), and native-feeling Home Screen launch on iPhone & iPad.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/platform-android-mobile.png" width="280" alt="Popcorn-Time Android Mobile APK UI" /><br/>
      <sub><b>Android Mobile APK</b> (<code>com.popcorntime.mobile</code>)<br/>Native ad-blocked WebView, landscape player lock & external players</sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/platform-ios-pwa.png" width="280" alt="Popcorn-Time iOS Safari Web App PWA" /><br/>
      <sub><b>iOS Web App (Safari PWA)</b><br/>Built-in install banner, Safari Share-sheet guide & full-screen mode</sub>
    </td>
  </tr>
</table>

---

## ✨ Key Features

- **Smart Multi-Host TMDB Reliability:** Automatic failover between `api.themoviedb.org` and `api.tmdb.org` prevents request timeouts on slower or throttled networks, supporting both the **built-in token** and personal TMDB Read Access Tokens ([setup guide](tmdb-tutorial.md)).
- **Language-First Discovery:** Quick filter chips (`English`, `Hindi`, `Tamil`, `Telugu`, `Malayalam`, `Kannada`, `Japanese`, `Korean`, `French`, `Spanish`, `German`, `Italian`) plus advanced Discover presets (genres, year range, runtime, rating, streaming providers, and age rating).
- **Highest Quality by Default:** Playback defaults to the highest available video resolution (`4K` / `1080p`) rather than low-bitrate `Auto` across Web, Desktop, Android Mobile, and Android TV.
- **Subtitles & Multi-Audio Controls:** Seamless subtitle track selection (`.vtt` / `.srt`), audio track switching, and server switching inside the embedded player—plus optional [Wyzie](wyzie-tutorial.md) & SubDL integration.
- **Native Android TV & Mobile Shells:** Built-in `AdBlocker` keeping subtitle assets intact, HiAnime HLS resolver, D-pad spatial navigation with focus-preserving Back navigation, and VLC / MX Player external playback on Mobile.
- **Desktop Power Features (Electron):** Offline video downloading (`yt-dlp` / `ffmpeg`), Picture-in-Picture pop-out window, Discord Rich Presence, local media folder playback, and automatic backup export/import.
- **Private & Local-First:** Watchlist, favorites, watch progress, per-episode history, and preferences stay on your device with JSON backup support.

---

## 📱 iOS App (IPA)

iOS only opens apps that are signed for your device, so the IPA has to be installed with a tool that signs it with your own Apple ID:

1. Install [AltStore](https://altstore.io), [SideStore](https://sidestore.io) or [Sideloadly](https://sideloadly.io).
2. Open `popcorn-time-ios.ipa` in that tool and sign in with your Apple ID.
3. On the device, trust your Apple ID under **Settings → General → VPN & Device Management**, and turn on **Developer Mode** if iOS asks (iOS 16 and later).

With a free Apple ID the signature lasts 7 days. AltStore and SideStore can renew it for you; with Sideloadly, install again. Opening the IPA any other way shows "integrity could not be verified". Requires iOS 15.4 or later and an internet connection.

The app loads the live website, so new designs and features appear without reinstalling.

---

## 📱 iOS Web App (PWA)

1. Open **[https://gyuv.github.io/Popcorn-Time/](https://gyuv.github.io/Popcorn-Time/)** in **Safari** on iPhone or iPad.
2. Tap the **Share** button in Safari's toolbar.
3. Choose **Add to Home Screen** → **Add**.
4. Launch **Popcorn-Time** from your Home Screen for a full-screen, app-like experience without browser bars.

---

## 🛠 Project Structure

```text
Popcorn-Time/
├── src/                    # Shared React UI, TMDB failover client, Discover & Player controls
├── android-tv/             # Android TV Kotlin shell (D-pad navigation, HUD, AdBlocker, WebView)
├── android-mobile/         # Android Mobile Kotlin shell (touch UI, orientation lock, external players)
├── index.js                # Electron main process (downloads, Discord RPC, PiP, IPC handlers)
├── public/                 # App icons, logo assets, and PWA manifest
├── screenshots/            # Platform & tutorial screenshots
└── .github/workflows/      # CI/CD pipelines for Web, Android TV, Android Mobile, Win, macOS & Linux
```

---

## 🚀 Build from Source

```bash
# 1. Install dependencies
npm install

# 2. Website / PWA development & production build
npm run web:dev
npm run build
npm run preview

# 3. Desktop Electron app & installers
npm run start
npm run dist:mac        # macOS universal .dmg
npm run dist:win        # Windows Setup .exe
npm run dist:linux      # Linux .AppImage, .deb, .rpm, .pacman

# 4. Android APKs (requires Android SDK + JDK 17)
npm run android:tv:apk
npm run android:mobile:apk
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening pull requests, and check [tmdb-tutorial.md](tmdb-tutorial.md) / [wyzie-tutorial.md](wyzie-tutorial.md) for optional API key setup.

---

<div align="center">

<sub>This product uses the TMDB API but is not endorsed or certified by TMDB. Licensed under <a href="LICENSE">GPL-3.0</a>.</sub>

</div>
