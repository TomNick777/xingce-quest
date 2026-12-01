import { spawn, exec } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const PIDS_FILE = path.join(DATA_DIR, '.pids.json');

const BACKEND_URL = 'http://127.0.0.1:3001/api/settings';
const FRONTEND_URL = 'http://localhost:5173';

async function isUp(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch {
    return false;
  }
}

function readPids() {
  try {
    if (fs.existsSync(PIDS_FILE)) {
      return JSON.parse(fs.readFileSync(PIDS_FILE, 'utf-8'));
    }
  } catch {
    // ignore
  }
  return {};
}

function writePids(pids) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(PIDS_FILE, JSON.stringify(pids, null, 2));
}

function openBrowser(url) {
  exec(`cmd /c start "" "${url}"`, { windowsHide: true });
}

async function main() {
  const pids = readPids();

  if (!(await isUp(BACKEND_URL))) {
    const serverProc = spawn(process.execPath, ['--watch', 'server/index.mjs'], {
      cwd: ROOT_DIR,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    serverProc.unref();
    pids.serverPid = serverProc.pid;
  }

  if (!(await isUp(FRONTEND_URL))) {
    const viteBin = path.join(ROOT_DIR, 'client', 'node_modules', 'vite', 'bin', 'vite.js');
    const clientProc = spawn(process.execPath, [viteBin, '--host', 'localhost', '--port', '5173'], {
      cwd: path.join(ROOT_DIR, 'client'),
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    clientProc.unref();
    pids.clientPid = clientProc.pid;
  }

  writePids(pids);

  // Poll until frontend is ready (up to 15s)
  for (let i = 0; i < 30; i++) {
    if (await isUp(FRONTEND_URL)) break;
    await new Promise((r) => setTimeout(r, 500));
  }

  openBrowser(FRONTEND_URL);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
