# GymLog

GymLog is a mobile-first web app for recording and analyzing workouts directly
in the browser. Its interface is designed primarily for iPhone, but it works on
any modern device.

## Features

- Record sets with exercise, weight, repetitions, RPE, set type, and notes.
- Group sets into sessions and exercise blocks.
- Automatically suggest previously used exercises.
- Manage the current session, delete sets, or close the session.
- Weekly report with:
  - number of sets;
  - total volume;
  - number of sessions;
  - best weight for each exercise;
  - comparison with the previous week.
- Warm-up sets are excluded from weekly progress calculations.
- History of the latest 30 recorded sets.
- Export and import data in JSON format.
- Local storage through IndexedDB and session state through localStorage.
- Web App Manifest for installation as a standalone app on iOS and other devices.

## Project structure

```text
GymLog/
├── index.html   # Web app interface and structure
├── app.js       # Logic, IndexedDB, sessions, report, and backup
├── manifest.json
├── sw.js        # Service worker for asset caching
└── icon.png     # App icon
```

## Run locally

Opening `GymLog/index.html` directly in the browser may be sufficient for some
features, but using a local HTTP server is recommended.

For example, from the `GymLog` folder:

```powershell
py -m http.server 8000
```

Then visit `http://localhost:8000`.

Alternatively, use the **Live Server** extension for VS Code.

## Install on iPhone

1. Start the web app in Safari using a server reachable from the iPhone.
2. Open the Share menu.
3. Select **Add to Home Screen**.

For remote hosting, the site should be served over HTTPS. On a local network,
the HTTP address of the host machine may also work while Safari permits local
execution.

## Data storage and backup

Sets are saved in the browser's IndexedDB database, so they remain on the
device after the page is closed. Clearing the site's data or changing browser
profile may remove them.

The **History / Backup** panel allows you to:

- export all data to a `gymlog-backup-YYYY-MM-DD.json` file;
- re-import a backup into the same or another installation.

## Technologies

- HTML5
- CSS
- Vanilla JavaScript
- IndexedDB
- Web App Manifest
- Service Worker
