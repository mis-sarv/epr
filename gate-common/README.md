# Gate links (Gate-1 and Gate-2): one common folder, two tiny link folders

```
gate-1/index.html      the Gate-1 link   https://<site>/gate-1/
gate-2/index.html      the Gate-2 link   https://<site>/gate-2/
gate-common/           EVERYTHING else, once, shared by both gates (no duplicate file anywhere)
```

Deploy the three folders **together** (the same repo / site root, side by side). The links open the gate app directly: the guard logs in with his own Emp Code + PIN and goes straight into the gate. No launcher, no Apps button. Only a user who has that gate's app right can log in on that gate's link (the server decides).

## What is in `gate-common/`

| File | What it is |
|---|---|
| `gate-config.js` | Which gate? (`window.GATE_G` on a login page, `?g=1` / `?g=2` on the gate app) → `GATE_CFG` (app key, names, ERP page name) and `gk()` (this gate's phone-storage key names). The ONLY place where Gate-1 and Gate-2 differ |
| `gate.html` | The gate app for both gates (`gate.html?g=1`, `gate.html?g=2`) |
| `login.js`, `login.css` | The login page (Employee Code dropdown, wrong-PIN timer, offline guard login) |
| `gate-entry-core.js` | Link layer: login helpers, offline guard login, "this session belongs to this gate's link", auto logout |
| `sso-gate-link.js` | `sso-gate.js` whose "go to login" goes to the link's login page |
| `gate-link.js`, `gate-reports.js`, `offline-sync.js`, `sync-button.js`, `upload-guard.js`, `live-assist.js`, `caps-input.js`, `hover-tip.js`, `sso-preboot.js`, `sarv-qr.js`, `tw-guard.js`, `ios-*.css/js`, `tw/gate_2.css` | The shared files the gate needs (this folder's own copies; the rest of the ERP is not needed) |
| `sql/GATE_LINK_MIGRATION.sql` | The server part (run once in the Supabase SQL Editor) |

## Deploy

1. Run `sql/GATE_LINK_MIGRATION.sql` (idempotent) in the Supabase SQL Editor.
2. Upload / push `gate-1/`, `gate-2/` and `gate-common/` together. Links: `https://<site>/gate-1/` and `https://<site>/gate-2/`.
3. Admin Panel › Users › Apps: switch **Gate-1** / **Gate-2** ON for each guard of that gate (the Admin has every right).

## How it works

- Login (`gate_link_login`) checks Emp Code + PIN and the gate's app right **on the server**, then creates the guard's own ERP session limited to that gate's app. Wrong PIN: tries 1 and 2 free, from the 3rd a wait of 1, 2, 3 … minutes (shown as a timer, counted on the server).
- The Employee Code box opens a popup list of the users who have this gate's right (name + code, search box).
- The gate's **Log out** = the next guard logs in. **Auto logout at 8:00 AM and 8:00 PM** (India time; a login in the 15 minutes before it is spared).
- The gate keeps the same phone-storage keys, ERP page names (`gate_1.html` / `gate_2.html`) as the launcher-linked gates, so the Admin's Upload rules, Sync button and App Switch apply as before.
- The launcher-linked pages (`gate_1.html`, `gate_2.html` in the ERP root) are separate files and are not touched by these folders.

## Maintenance (the rule)

Every change is made **in these three folders only**, never in the ERP root files. A change for both gates is made once in `gate-common/`. Only if something must differ per gate, put it in `gate-config.js` (a value in `GATE_CFG`) or test `GATE_ID` in the code. Nothing is generated; there is no script to run.
