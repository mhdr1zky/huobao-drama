import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const [cli, entry, lifecycleLog] = process.argv.slice(2);
let retryDelay = 3000;

function record(message) {
  const line = `${new Date().toISOString()} backend ${message}\n`;
  try {
    appendFileSync(lifecycleLog, line);
  } catch (error) {
    console.error(line.trim(), error.message);
  }
}

function startBackend() {
  const startedAt = Date.now();
  const child = spawn(process.execPath, [cli, entry], {
    stdio: 'inherit',
    windowsHide: true,
  });

  child.once('spawn', () => record(`started pid=${child.pid}`));
  child.once('error', (error) => record(`spawn-error ${error.message}`));
  child.once('close', (code, signal) => {
    if (Date.now() - startedAt >= 60000) retryDelay = 3000;
    record(`exited pid=${child.pid} exitCode=${code} signal=${signal} retryMs=${retryDelay}`);
    setTimeout(startBackend, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  });
}

startBackend();
