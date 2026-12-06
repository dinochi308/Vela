const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createFileOps } = require('../electron/fileOps.cjs');
const { createRecentFileService } = require('../electron/recentFiles.cjs');
const { createPendingFileQueue } = require('../electron/pendingFiles.cjs');

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-recent-test-'));
  return Promise.resolve()
    .then(() => fn(dir))
    .finally(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

function setup(dir, { maxReadBytes } = {}) {
  const fileOps = createFileOps({ fsModule: fs, ...(maxReadBytes ? { maxReadBytes } : {}) });
  const service = createRecentFileService({
    fsModule: fs,
    storagePath: path.join(dir, 'recent-files.json'),
    fileOps,
  });
  return { fileOps, service };
}

test('openByPath rejects paths outside the main-process recent list', async () => {
  await withTempDir(async (dir) => {
    const { fileOps, service } = setup(dir);
    const listed = path.join(dir, 'known.md');
    const unlisted = path.join(dir, 'secret.txt');
    fs.writeFileSync(listed, '# Known\n', 'utf8');
    fs.writeFileSync(unlisted, 'secret\n', 'utf8');
    service.addPath(listed);

    assert.ok(service.openByPath(listed), 'listed path must be readable');
    assert.equal(service.openByPath(unlisted), null, 'unlisted path must be rejected');
    assert.equal(
      service.openByPath(path.join(dir, 'notes.md')),
      null,
      'existing but unlisted .md must also be rejected'
    );
    assert.equal(
      fileOps.isAllowedSavePath(unlisted),
      false,
      'rejected reads must never register into the write whitelist'
    );
  });
});

test('openByPath registers into the write whitelist on successful open', async () => {
  await withTempDir(async (dir) => {
    const { fileOps, service } = setup(dir);
    const target = path.join(dir, 'open.md');
    fs.writeFileSync(target, '# Open\n', 'utf8');
    service.addPath(target);

    const payload = service.openByPath(target);
    assert.ok(payload);
    assert.equal(payload.name, 'open.md');
    assert.equal(payload.content, '# Open\n');
    assert.equal(
      fileOps.isAllowedSavePath(target),
      true,
      'successful open-as-tab must allow write-back via vela:save-file'
    );
  });
});

test('openByPath enforces the read size limit', async () => {
  await withTempDir(async (dir) => {
    const { fileOps, service } = setup(dir, { maxReadBytes: 8 });
    const target = path.join(dir, 'big.md');
    fs.writeFileSync(target, 'A'.repeat(64), 'utf8');
    service.addPath(target);

    assert.equal(service.openByPath(target), null, 'oversized listed file must be rejected');
    assert.equal(
      fileOps.isAllowedSavePath(target),
      false,
      'oversized rejection must not register the path'
    );

    const small = path.join(dir, 'small.md');
    fs.writeFileSync(small, '# ok\n', 'utf8');
    service.addPath(small);
    assert.ok(service.openByPath(small));
  });
});

test('recent list persists to userData storage and reloads', async () => {
  await withTempDir(async (dir) => {
    const storagePath = path.join(dir, 'recent-files.json');
    const target = path.join(dir, 'doc.md');
    fs.writeFileSync(target, '# Doc\n', 'utf8');

    const first = createRecentFileService({
      fsModule: fs,
      storagePath,
      fileOps: createFileOps({ fsModule: fs }),
    });
    first.addPath(target);
    assert.equal(first.list().length, 1);
    assert.ok(fs.existsSync(storagePath), 'list must be persisted to disk');

    const second = createRecentFileService({
      fsModule: fs,
      storagePath,
      fileOps: createFileOps({ fsModule: fs }),
    });
    assert.equal(second.list().length, 1, 'list must reload from storage');
    assert.equal(second.list()[0].filePath, path.resolve(target));
    assert.ok(second.openByPath(target), 'reloaded entry must be openable');
  });
});

test('addPath dedupes by path and re-stamps the open time', async () => {
  await withTempDir(async (dir) => {
    const { service } = setup(dir);
    const target = path.join(dir, 'doc.md');
    fs.writeFileSync(target, '# Doc\n', 'utf8');

    assert.equal(service.addPath(target, 100), true);
    assert.equal(service.addPath(target, 200), true, 'same path must not duplicate');
    assert.equal(service.list().length, 1);
    assert.equal(service.list()[0].lastOpenedAt, 200);

    assert.equal(service.addPath(path.join(dir, 'missing.md')), false);
    assert.equal(service.addPath(dir), false, 'directories are not entries');
    assert.equal(service.addPath(''), false);
  });
});

test('removePath drops entries and persists the removal', async () => {
  await withTempDir(async (dir) => {
    const storagePath = path.join(dir, 'recent-files.json');
    const target = path.join(dir, 'doc.md');
    fs.writeFileSync(target, '# Doc\n', 'utf8');
    const service = createRecentFileService({
      fsModule: fs,
      storagePath,
      fileOps: createFileOps({ fsModule: fs }),
    });
    service.addPath(target);
    assert.equal(service.removePath(target), true);
    assert.equal(service.list().length, 0);
    assert.equal(service.removePath(target), false);

    const reloaded = createRecentFileService({
      fsModule: fs,
      storagePath,
      fileOps: createFileOps({ fsModule: fs }),
    });
    assert.equal(reloaded.list().length, 0, 'removal must be persisted');
    assert.equal(reloaded.openByPath(target), null, 'removed path is no longer accessible');
  });
});

test('pendingFileQueue dedupes paths and drains cleanly', () => {
  const queue = createPendingFileQueue();
  assert.equal(queue.push('C:\\docs\\a.md'), true);
  assert.equal(queue.push('c:\\DOCS\\a.md'), false, 'same file must queue once (win32 casing)');
  assert.equal(queue.push('C:\\docs\\b.md'), true);
  assert.equal(queue.size(), 2);
  assert.equal(queue.has('c:\\docs\\b.md'), true);

  const drained = queue.drain();
  assert.equal(drained.length, 2);
  assert.equal(queue.size(), 0);
  assert.equal(queue.has('C:\\docs\\a.md'), false);
  assert.equal(queue.push('C:\\docs\\a.md'), true, 'drained path can be queued again');
});

test('pendingFileQueue tolerates invalid entries and posix paths', () => {
  const queue = createPendingFileQueue({ platform: 'linux' });
  assert.equal(queue.push(''), false);
  assert.equal(queue.push(null), false);
  assert.equal(queue.push('/home/u/a.md'), true);
  assert.equal(queue.push('/HOME/U/a.md'), true, 'posix keys stay case-sensitive');
  assert.equal(queue.size(), 2);
  assert.equal(queue.pushMany(['/home/u/a.md', '/home/u/c.md']), 1);
  assert.equal(queue.size(), 3);
});
