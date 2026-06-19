const { spawn } = require('node:child_process');
const path = require('node:path');

const WORKER_PATH = path.join(__dirname, '..', 'python', 'worker.py');

function runWorker({
  payload,
  onEvent,
  pythonCommand = 'python',
  env = {},
  workerPath = WORKER_PATH,
  timeoutMs = 180000,
}) {
  const child = spawn(pythonCommand, [workerPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ...env,
    },
    windowsHide: true,
  });

  let stdoutBuffer = '';
  let stderrBuffer = '';
  let settled = false;
  let finalResult = null;

  const promise = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new Error(`Photoshop worker timed out after ${Math.round(timeoutMs / 1000)} seconds.`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString();
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.trim()) {
          continue;
        }

        let message;

        try {
          message = JSON.parse(line);
        } catch (error) {
          settled = true;
          clearTimeout(timeout);
          reject(new Error(`Worker emitted invalid JSON: ${line}`));
          child.kill();
          return;
        }

        if (message.type === 'progress' && typeof onEvent === 'function') {
          onEvent(message);
        }

        if (message.type === 'result') {
          finalResult = message;
        }

        if (message.type === 'error') {
          settled = true;
          clearTimeout(timeout);
          reject(new Error(message.error || 'Python worker failed.'));
          child.kill();
          return;
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBuffer += chunk.toString();
    });

    child.on('error', (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      reject(error);
    });

    child.on('close', (code, signal) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);

      if (signal === 'SIGTERM') {
        reject(new Error('Worker cancelled.'));
        return;
      }

      if (code !== 0) {
        reject(
          new Error(stderrBuffer.trim() || `Python worker exited with code ${code}.`),
        );
        return;
      }

      if (!finalResult) {
        reject(
          new Error(stderrBuffer.trim() || 'Python worker exited without a result payload.'),
        );
        return;
      }

      resolve(finalResult);
    });
  });

  child.stdin.write(JSON.stringify(payload));
  child.stdin.end();

  return {
    promise,
    cancel() {
      if (!child.killed) {
        child.kill();
      }
    },
  };
}

module.exports = {
  WORKER_PATH,
  runWorker,
};
