import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PIDS_FILE = path.join(ROOT_DIR, 'data', '.pids.json');

if (fs.existsSync(PIDS_FILE)) {
  try {
    const pids = JSON.parse(fs.readFileSync(PIDS_FILE, 'utf-8'));
    for (const rawPid of [pids.serverPid, pids.clientPid]) {
      const pid = Number(rawPid);
      if (Number.isInteger(pid) && pid > 0) {
        try {
          execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        } catch {
          // already exited
        }
      }
    }
  } catch {
    // ignore
  }
  fs.rmSync(PIDS_FILE, { force: true });
}
