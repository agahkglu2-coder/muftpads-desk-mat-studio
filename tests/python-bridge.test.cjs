const path = require('node:path');

const { runWorker } = require('../electron/python-bridge.cjs');

const workerPath = path.join(__dirname, 'fixtures', 'mock-worker.py');
const runningWorkers = [];

afterEach(() => {
  while (runningWorkers.length) {
    const worker = runningWorkers.pop();
    worker.cancel();
  }
});

describe('python-bridge', () => {
  test('streams progress events and resolves with result payload', async () => {
    const events = [];
    const worker = runWorker({
      pythonCommand: 'python',
      workerPath,
      payload: {
        mode: 'stream',
      },
      onEvent: (event) => events.push(event),
    });
    runningWorkers.push(worker);

    const result = await worker.promise;

    expect(events).toHaveLength(2);
    expect(events[0].status).toBe('running');
    expect(result.ok).toBe(true);
    expect(result.summary.completed).toBe(1);
  });

  test('rejects when the worker emits invalid json', async () => {
    const worker = runWorker({
      pythonCommand: 'python',
      workerPath,
      payload: {
        mode: 'invalid-json',
      },
    });
    runningWorkers.push(worker);

    await expect(worker.promise).rejects.toThrow(/invalid JSON/i);
  });
});
