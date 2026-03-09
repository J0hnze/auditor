# Auditor — Personal Finance Dashboard

A local-first finance tracker for income, expenses, bills, debts, and tax calculations.
All data is stored in your browser's `localStorage` — nothing leaves your machine.

---

## Running on Ubuntu (Local Network Access)

These steps will get Auditor running on an Ubuntu machine and accessible from any
device on your home network (phone, tablet, other laptops).

### 1. Install Node.js

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
```

Verify the install:

```bash
node -v   # should print v20.x.x or higher
npm -v
```

### 2. Copy the project to the Ubuntu machine

**Option A — USB / file copy:**
Copy the `auditor` folder to somewhere like `~/Developer/projects/auditor`.

**Option B — Git (if you have a private repo):**
```bash
git clone <your-repo-url> ~/Developer/projects/auditor
```

> The `imports/`, `exports/`, and any `.xlsx` files are excluded from git
> via `.gitignore` so your financial data is never committed.

### 3. Install dependencies

```bash
cd ~/Developer/projects/auditor
npm install
```

### 4. Run on your local network

The `--host` flag tells Vite to listen on all network interfaces, making it
accessible from other devices on the same WiFi/LAN.

```bash
npm run dev -- --host
```

You will see output like:

```
  VITE v7.x.x  ready in 400 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: http://192.168.1.50:5173/
```

Open the **Network** URL (`http://192.168.x.x:5173/`) on any device connected
to your home network.

> **Finding your Ubuntu machine's IP address:**
> ```bash
> ip a | grep "inet " | grep -v 127
> ```
> Look for something like `192.168.1.50` or `10.0.0.x`.

### 5. Allow the port through the firewall (if UFW is active)

```bash
sudo ufw allow 5173/tcp
sudo ufw status
```

---

## Running as a persistent background service (systemd)

If you want Auditor to start automatically on boot and stay running without a
terminal open, set it up as a systemd service.

### Create the service file

Replace `YOUR_USERNAME` with your Ubuntu username (check with `whoami`).

```bash
sudo nano /etc/systemd/system/auditor.service
```

Paste the following (adjust the paths if needed):

```ini
[Unit]
Description=Auditor Finance Dashboard
After=network.target

[Service]
Type=simple
User=YOUR_USERNAME
WorkingDirectory=/home/YOUR_USERNAME/Developer/projects/auditor
ExecStart=/usr/bin/npm run dev -- --host
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=development

[Install]
WantedBy=multi-user.target
```

### Enable and start the service

```bash
sudo systemctl daemon-reload
sudo systemctl enable auditor
sudo systemctl start auditor
```

### Check it is running

```bash
sudo systemctl status auditor
```

### View logs

```bash
journalctl -u auditor -f
```

### Stop / restart

```bash
sudo systemctl stop auditor
sudo systemctl restart auditor
```

---

## Accessing from other devices

| Device | URL |
|--------|-----|
| Ubuntu machine itself | `http://localhost:5173` |
| Phone / tablet (same WiFi) | `http://192.168.x.x:5173` |
| Other laptop (same network) | `http://192.168.x.x:5173` |

Replace `192.168.x.x` with your Ubuntu machine's actual local IP address.

> The app only works on your local network — it is not accessible from the internet.
> Your data stays in the browser's localStorage on whichever device you open it on.
> If you use multiple devices, use the **Export JSON** button to back up and transfer
> your data between them.

---

## Updating the app

```bash
cd ~/Developer/projects/auditor
git pull           # if using git
npm install        # in case dependencies changed
sudo systemctl restart auditor
```

---

## Import folder

Place your XLSX files in `auditor/imports/` before importing them through the app.
This folder is excluded from git.

```
auditor/
├── imports/          ← put your .xlsx files here (gitignored)
├── exports/          ← JSON backups saved here (gitignored)
├── src/              ← app source code
└── ...
```

---

## Tech stack

- **Vite + React + TypeScript** — frontend framework
- **Tailwind CSS v4** — styling
- **Recharts** — charts
- **xlsx** — spreadsheet parsing
- **localStorage** — all data storage (no database, no server)
