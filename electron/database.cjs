const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js/dist/sql-asm.js');

const PRODUCT_STAGES = [
  'competitors_collected',
  'research_ready',
  'prompt_ready',
  'awaiting_design',
  'design_validated',
  'mockups_ready',
  'seo_ready',
  'awaiting_approval',
  'approved',
  'etsy_draft',
];

class PersistentSqlite {
  constructor(SQL, filePath) {
    this.filePath = filePath;
    this.database = fs.existsSync(filePath)
      ? new SQL.Database(fs.readFileSync(filePath))
      : new SQL.Database();
    this.inTransaction = false;
    this.database.run('PRAGMA foreign_keys = ON');
  }

  persist() {
    const temporary = `${this.filePath}.tmp`;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(temporary, Buffer.from(this.database.export()));
    fs.renameSync(temporary, this.filePath);
  }

  exec(sql) {
    const normalized = sql.trim().toUpperCase();
    this.database.exec(sql);
    if (normalized === 'BEGIN') this.inTransaction = true;
    if (normalized === 'COMMIT' || normalized === 'ROLLBACK') this.inTransaction = false;
    if (!this.inTransaction) this.persist();
  }

  prepare(sql) {
    const execute = (params, mode) => {
      const statement = this.database.prepare(sql);
      try {
        statement.bind(params);
        if (mode === 'run') {
          while (statement.step()) {}
          if (!this.inTransaction) this.persist();
          return { changes: this.database.getRowsModified() };
        }
        if (mode === 'get') return statement.step() ? statement.getAsObject() : undefined;
        const rows = [];
        while (statement.step()) rows.push(statement.getAsObject());
        return rows;
      } finally {
        statement.free();
      }
    };
    return {
      run: (...params) => execute(params, 'run'),
      get: (...params) => execute(params, 'get'),
      all: (...params) => execute(params, 'all'),
    };
  }

  close() {
    this.persist();
    this.database.close();
  }
}

class AppDatabase {
  static async create(app) {
    const SQL = await initSqlJs();
    return new AppDatabase(app, SQL);
  }

  constructor(app, SQL) {
    if (!SQL) throw new Error('Use AppDatabase.create(app) to initialize SQLite.');
    this.filePath = path.join(app.getPath('userData'), 'desk-mat-studio.sqlite');
    this.db = new PersistentSqlite(SQL, this.filePath);
    this.migrate();
    this.recoverInterruptedJobs();
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS research_batches (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS competitor_listings (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES research_batches(id) ON DELETE CASCADE,
        source_url TEXT NOT NULL,
        etsy_listing_id TEXT,
        etsy_shop_id TEXT,
        payload_json TEXT NOT NULL,
        collected_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        batch_id TEXT REFERENCES research_batches(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        stage TEXT NOT NULL,
        design_path TEXT,
        brief_json TEXT,
        prompt_text TEXT,
        validation_json TEXT,
        mockups_json TEXT,
        listing_json TEXT,
        compliance_json TEXT,
        etsy_listing_id TEXT UNIQUE,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS keyword_evidence (
        id TEXT PRIMARY KEY,
        phrase TEXT NOT NULL,
        profile TEXT NOT NULL DEFAULT 'deskMat',
        source TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        collected_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS job_queue (
        id TEXT PRIMARY KEY,
        product_id TEXT REFERENCES products(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS publish_attempts (
        product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
        idempotency_key TEXT NOT NULL UNIQUE,
        etsy_listing_id TEXT,
        status TEXT NOT NULL,
        response_json TEXT,
        updated_at TEXT NOT NULL
      );
    `);
  }

  now() {
    return new Date().toISOString();
  }

  createBatch(name) {
    const id = crypto.randomUUID();
    const now = this.now();
    this.db.prepare(
      'INSERT INTO research_batches (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    ).run(id, name || `Research ${now.slice(0, 10)}`, now, now);
    return this.getBatch(id);
  }

  getBatch(id) {
    return this.db.prepare('SELECT * FROM research_batches WHERE id = ?').get(id) || null;
  }

  listBatches() {
    return this.db.prepare('SELECT * FROM research_batches ORDER BY created_at DESC').all();
  }

  saveCompetitors(batchId, listings) {
    const insert = this.db.prepare(`
      INSERT INTO competitor_listings
      (id, batch_id, source_url, etsy_listing_id, etsy_shop_id, payload_json, collected_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    this.db.exec('BEGIN');
    try {
      for (const listing of listings) {
        insert.run(
          crypto.randomUUID(),
          batchId,
          listing.sourceUrl,
          listing.listingId || null,
          listing.shopId || null,
          JSON.stringify(listing),
          this.now(),
        );
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.listCompetitors(batchId);
  }

  listCompetitors(batchId) {
    return this.db.prepare(
      'SELECT payload_json FROM competitor_listings WHERE batch_id = ? ORDER BY collected_at',
    ).all(batchId).map((row) => JSON.parse(row.payload_json));
  }

  createProduct({ batchId = null, name = 'Untitled desk mat' } = {}) {
    const id = crypto.randomUUID();
    const now = this.now();
    this.db.prepare(`
      INSERT INTO products (id, batch_id, name, stage, created_at, updated_at)
      VALUES (?, ?, ?, 'competitors_collected', ?, ?)
    `).run(id, batchId, name, now, now);
    return this.getProduct(id);
  }

  getProduct(id) {
    const row = this.db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    return row ? this.hydrateProduct(row) : null;
  }

  listProducts() {
    return this.db.prepare('SELECT * FROM products ORDER BY updated_at DESC').all()
      .map((row) => this.hydrateProduct(row));
  }

  updateProduct(id, patch) {
    const allowed = new Map([
      ['name', 'name'], ['stage', 'stage'], ['designPath', 'design_path'],
      ['brief', 'brief_json'], ['prompt', 'prompt_text'], ['validation', 'validation_json'],
      ['mockups', 'mockups_json'], ['listing', 'listing_json'],
      ['compliance', 'compliance_json'], ['etsyListingId', 'etsy_listing_id'], ['error', 'error'],
    ]);
    const assignments = [];
    const values = [];
    for (const [key, value] of Object.entries(patch)) {
      if (!allowed.has(key)) continue;
      if (key === 'stage' && !PRODUCT_STAGES.includes(value)) {
        throw new Error(`Unsupported product stage: ${value}`);
      }
      assignments.push(`${allowed.get(key)} = ?`);
      values.push(['brief', 'validation', 'mockups', 'listing', 'compliance'].includes(key)
        ? JSON.stringify(value) : value);
    }
    if (!assignments.length) return this.getProduct(id);
    assignments.push('updated_at = ?');
    values.push(this.now(), id);
    this.db.prepare(`UPDATE products SET ${assignments.join(', ')} WHERE id = ?`).run(...values);
    return this.getProduct(id);
  }

  findPublishAttempt(productId) {
    return this.db.prepare('SELECT * FROM publish_attempts WHERE product_id = ?').get(productId) || null;
  }

  recoverInterruptedJobs() {
    this.db.prepare(`
      UPDATE job_queue SET status = 'pending', error = 'Application stopped during this job', updated_at = ?
      WHERE status = 'running'
    `).run(this.now());
  }

  enqueueJob(productId, type, payload = {}) {
    const existing = this.db.prepare(`
      SELECT * FROM job_queue WHERE product_id = ? AND type = ? AND status IN ('pending', 'running')
      ORDER BY created_at DESC LIMIT 1
    `).get(productId, type);
    if (existing) return existing;
    const id = crypto.randomUUID();
    const now = this.now();
    this.db.prepare(`
      INSERT INTO job_queue (id, product_id, type, status, payload_json, created_at, updated_at)
      VALUES (?, ?, ?, 'pending', ?, ?, ?)
    `).run(id, productId, type, JSON.stringify(payload), now, now);
    return this.getJob(id);
  }

  getJob(id) {
    return this.db.prepare('SELECT * FROM job_queue WHERE id = ?').get(id) || null;
  }

  listJobs() {
    return this.db.prepare('SELECT * FROM job_queue ORDER BY created_at DESC LIMIT 500').all();
  }

  startJob(id) {
    this.db.prepare(`
      UPDATE job_queue SET status = 'running', attempts = attempts + 1, error = NULL, updated_at = ? WHERE id = ?
    `).run(this.now(), id);
    return this.getJob(id);
  }

  finishJob(id, status, error = '') {
    if (!['completed', 'error', 'cancelled'].includes(status)) throw new Error(`Invalid job result: ${status}`);
    this.db.prepare('UPDATE job_queue SET status = ?, error = ?, updated_at = ? WHERE id = ?')
      .run(status, error || null, this.now(), id);
    return this.getJob(id);
  }

  savePublishAttempt(productId, patch) {
    const current = this.findPublishAttempt(productId);
    const key = current?.idempotency_key || patch.idempotencyKey || crypto.randomUUID();
    this.db.prepare(`
      INSERT INTO publish_attempts
        (product_id, idempotency_key, etsy_listing_id, status, response_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(product_id) DO UPDATE SET
        etsy_listing_id = excluded.etsy_listing_id,
        status = excluded.status,
        response_json = excluded.response_json,
        updated_at = excluded.updated_at
    `).run(
      productId,
      key,
      patch.etsyListingId || current?.etsy_listing_id || null,
      patch.status,
      JSON.stringify(patch.response || {}),
      this.now(),
    );
    return this.findPublishAttempt(productId);
  }

  hydrateProduct(row) {
    const parsed = { ...row };
    for (const [column, key] of [
      ['brief_json', 'brief'], ['validation_json', 'validation'], ['mockups_json', 'mockups'],
      ['listing_json', 'listing'], ['compliance_json', 'compliance'],
    ]) {
      parsed[key] = row[column] ? JSON.parse(row[column]) : null;
      delete parsed[column];
    }
    parsed.designPath = row.design_path;
    parsed.etsyListingId = row.etsy_listing_id;
    delete parsed.design_path;
    delete parsed.etsy_listing_id;
    return parsed;
  }
}

module.exports = { AppDatabase, PRODUCT_STAGES };
