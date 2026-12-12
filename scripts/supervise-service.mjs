import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';

const [service, lifecycleLog, cli, ...args] = process.argv.slice(2);
const restartFile = process.env.HUOBAO_RESTART_FILE;
let generation = restartFile && (readRestartRequest()?.generation || createHash('sha256').update(restartFile).digest('hex'));
let child;
let retryTimer;
let stopTimer;
let stopping = false;
let restarting = false;
let retryDelay = 3000;

function readRestartRequest() {
  try {
    return JSON.parse(readFileSync(restartFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') record(`restart-file-error ${error.message}`);
  }
}

function record(message) {
  const line = `${new Date().toISOString()} ${service} ${message}\n`;
  try {
    appendFileSync(lifecycleLog, line);
  } catch (error) {
    console.error(line.trim(), error.message);
  }
}

function startService() {
  const startedAt = Date.now();
  child = spawn(process.execPath, [cli, ...args], {
    env: {
      ...process.env,
      ...(generation && { HUOBAO_RESTART_GENERATION: generation }),
      ...(service === 'backend' && { HUOBAO_MANAGED_RESTART: '1' }),
    },
    stdio: 'inherit',
    windowsHide: true,
  });
  const current = child;

  current.once('spawn', () => record(`started pid=${current.pid}`));
  current.on('error', (error) => record(`process-error ${error.message}`));
  current.once('close', (code, signal) => {
    child = undefined;
    clearTimeout(stopTimer);
    if (stopping) return;
    if (restarting) {
      restarting = false;
      retryDelay = 3000;
      startService();
      return;
    }
    if (Date.now() - startedAt >= 60000) retryDelay = 3000;
    record(`exited pid=${current.pid} exitCode=${code} signal=${signal} retryMs=${retryDelay}`);
    retryTimer = setTimeout(startService, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  });
}

function stopService() {
  if (!child) return;
  const current = child;
  clearTimeout(stopTimer);
  current.kill('SIGTERM');
  stopTimer = setTimeout(() => current.kill('SIGKILL'), 5000);
}

const restartPoll = restartFile && setInterval(() => {
  const request = readRestartRequest();
  if (!request?.generation || request.generation === generation || !(request.restartAt <= Date.now())) return;
  generation = request.generation;
  record(`restart requested generation=${generation}`);
  clearTimeout(retryTimer);
  if (child) {
    restarting = true;
    stopService();
  } else {
    startService();
  }
}, 250);

function shutdown() {
  stopping = true;
  clearInterval(restartPoll);
  clearTimeout(retryTimer);
  stopService();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
startService();
