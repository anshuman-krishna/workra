import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
// nothing listens on port 1. each test file starts its own server and connects to that.
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/unused';
process.env.ACCESS_TOKEN_SECRET = 'only-used-by-the-tests-and-long-enough';
process.env.WEB_ORIGIN = 'http://localhost:3000';
process.env.LOG_LEVEL = 'fatal';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), 'workra-test-'));
process.env.STORAGE_MAX_UPLOAD_BYTES = String(1024 * 1024);
delete process.env.ANTHROPIC_API_KEY;
