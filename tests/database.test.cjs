const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { AppDatabase } = require('../electron/database.cjs');

const tempDirectories = [];

afterEach(() => {
  while (tempDirectories.length) fs.rmSync(tempDirectories.pop(), { recursive: true, force: true });
});

describe('SQLite workflow repository', () => {
  test('persists products, stages, jobs and publish idempotency', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-mat-db-'));
    tempDirectories.push(directory);
    const database = await AppDatabase.create({ getPath: () => directory });
    const batch = database.createBatch('Pilot');
    const product = database.createProduct({ batchId: batch.id, name: 'Concept 01' });
    database.updateProduct(product.id, { stage: 'research_ready', brief: { recommendedConcept: 'Night garden' } });
    const job = database.enqueueJob(product.id, 'visual-scan', { imageCount: 4 });
    database.startJob(job.id);
    database.finishJob(job.id, 'completed');
    database.savePublishAttempt(product.id, { status: 'creating', idempotencyKey: 'stable-key' });

    expect(database.getProduct(product.id).brief.recommendedConcept).toBe('Night garden');
    expect(database.listJobs()[0]).toMatchObject({ status: 'completed', attempts: 1 });
    expect(database.findPublishAttempt(product.id).idempotency_key).toBe('stable-key');
    database.db.close();
  });
});
