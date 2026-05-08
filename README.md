# Portkilla

**Your listening ports, in plain sight. One click away from clarity.**

[Features](#features) · [Install](#install) · [Development](#development) · [How it works](#how-it-works) · [License](#license)

---

## Why Portkilla?

Every developer has been there: *something* is bound to **port 3000**, but **what**? Another tab, another terminal, another guess. Portkilla ends the scavenger hunt.

It sits quietly in the **system tray**, wakes when you need it, and answers in seconds: **which process owns which port**, where the executable lives, and-only if you insist-whether you want to **stop that process** (with a deliberate confirmation, not a slip of the finger).

No clutter. No enterprise bloat. A **small**, **fast**, **native-feeling** Windows utility with a UI that actually matches the seriousness of what you are about to kill.

---

## Features


|                             |                                                                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Tray-first workflow**     | Runs in the background; show or hide the window from the tray. Single-instance: only one Portkilla.                     |
| **Live port map**           | TCP **LISTENING** and **UDP** endpoints from `netstat`, with **PID** and resolved **process names**.                    |
| **Executable path**         | When Windows allows it, see the **full path** to the binary; **open the folder** in Explorer.                           |
| **Sortable table**          | Click column headers to sort by port, protocol, address, PID, or process name.                                          |
| **Kill with care**          | Custom, frameless **End process** dialog-same neon / glass language as the rest of the app, not a stock OS popup.       |
| **Start with Windows**      | Optional login startup (toggle in the header; first launch enables by default once).                                    |
| **Custom chrome**           | Frameless window with **minimize / maximize / close-to-tray** controls designed for this UI-not Windows default chrome. |
| **Loading that you notice** | Full-screen **scan** overlay while data loads: rings, branded icon pulse, and motion-no “loading” hidden in a footer.   |


---

## Preview

<p align="center">
  <img src="docs/1.png"" width="820" /><br />
</p>

<p align="center">
  <img src="docs/2.png" width="820" /><br />
</p>

<p align="center">
  <img src="docs/3.png" width="820" /><br />
</p>

<p align="center">
  <img src="docs/4.png" width="820" /><br />
</p>

<p align="center">
  <img src="docs/5.png"  width="820" /><br />
</p>

---

## Install

### From source (development)

Requirements: **Node.js 18+** and **npm**.

```bash
git clone https://github.com/shiralizaderashid/portkilla.git
cd portkilla
npm install
npm start
```

### Built installer (Windows)

```bash
npm run dist
```

Artifacts land in `**release/**` (NSIS installer). The app icon and tray use `**icon.png**` at the project root; `electron-builder` bundles it for the Windows executable and shortcuts.

---

## Development


| Script         | What it does                                                 |
| -------------- | ------------------------------------------------------------ |
| `npm start`    | Run Portkilla in development (Electron).                     |
| `npm run pack` | Package without a full installer (`electron-builder --dir`). |
| `npm run dist` | Production build + NSIS installer.                           |


### Project layout

```
portkilla/
├── main.js       # Tray, window, netstat/wmic/taskkill, IPC
├── preload.js    # Secure bridge to the renderer
├── index.html    # UI shell
├── styles.css    # The cyber / glass theme
├── renderer.js   # Table, sorting, modals, loading overlay
└── icon.png      # App, tray, and build icon
```

### Architecture (high level)

```mermaid
flowchart TB
  subgraph Renderer["Renderer (Chromium)"]
    UI[Table · Modals · Loader]
  end
  subgraph Main["Main (Node / Electron)"]
    Tray[Tray icon]
    Win[BrowserWindow]
    IPC[ipcMain handlers]
    Sys["netstat · wmic · taskkill"]
  end
  UI <-->|contextBridge / IPC| IPC
  IPC --> Sys
  Tray --> Win
```



---

## How it works

1. **Discovery** - Two `netstat` passes (`tcp` and `udp`) are parsed into unique `(protocol, address, port, PID)` rows.
2. **Names** - Process names come from **WMIC** (`Name`); executable paths use **WMIC** `ExecutablePath` when accessible.
3. **Termination** - On confirm, `**taskkill /PID <n> /F`** is invoked. That ends the **process**, not an abstract “port”-if one process listens on several ports, they all go with it.

---

## Safety & permissions

- Stopping **system or critical services** can destabilize the machine or drop the network-Portkilla warns you in the **End process** flow.  
- Some paths stay **hidden** ( - or a message) for protected or elevated processes; that is a Windows boundary, not a bug.  
- Use **Administrator** only if you know you need it (rare for day-to-day dev ports).

---

## Contributing

Issues and pull requests are welcome. If you change UI or IPC, keep **context isolation** intact (`preload.js` only - no `nodeIntegration` in the renderer).

---

## License

[MIT](LICENSE) - see the file for full text.

---

Built for developers who are tired of guessing which process stole their port.  
If Portkilla saved you a debugging session, consider leaving a **star** on the repo.

---

> This project was created by the author with assistance from AI tools.