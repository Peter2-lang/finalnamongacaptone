import test from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGE_FILE_MAX_BYTES, messageFileProblem, messageFilePrefix, messageFileType, messageFilesOf, sanitizeMessageFiles } from './messageFiles.ts';

test('supported files are accepted by extension; others, empty and oversized files are refused', () => {
  assert.equal(messageFileType('Report.PDF'), 'application/pdf');
  assert.equal(messageFileType('inventory.xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(messageFileProblem({ name: 'photo.jpg', size: 1200 }), null);
  assert.match(messageFileProblem({ name: 'virus.exe', size: 10 })!, /not a supported file/);
  assert.match(messageFileProblem({ name: 'a.pdf', size: 0 })!, /empty/);
  assert.match(messageFileProblem({ name: 'big.pdf', size: MESSAGE_FILE_MAX_BYTES + 1 })!, /10 MB/);
});

test('a sender can only attach files from their own upload folder, at most 5, with clean metadata', () => {
  const own = messageFilePrefix('user-1');
  const files = sanitizeMessageFiles([
    { id: 'a', name: 'memo.pdf', size: 100, path: `${own}x-memo.pdf`, extra: 'dropped' },
    { id: 'b', name: 'stolen.pdf', size: 100, path: `${messageFilePrefix('user-2')}y-stolen.pdf` },
    { id: 'c', name: 'trick.pdf', size: 100, path: `${own}../user-2/z.pdf` },
    { id: 'd', name: 'run.exe', size: 100, path: `${own}run.exe` },
    { id: 'e', name: 'dup.pdf', size: 100, path: `${own}x-memo.pdf` },
    ...Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, name: `n${i}.png`, size: 10, path: `${own}n${i}.png` })),
  ], 'user-1');
  assert.equal(files.length, 5);
  assert.deepEqual(files[0], { id: 'a', name: 'memo.pdf', mimeType: 'application/pdf', size: 100, path: `${own}x-memo.pdf` });
  assert.ok(files.every(file => file.path.startsWith(own)));
  assert.deepEqual(sanitizeMessageFiles('nope', 'user-1'), []);
});

test('older messages without file records show no files', () => {
  assert.deepEqual(messageFilesOf({ attachments: ['legacy', { name: 'x' }] }), []);
  assert.equal(messageFilesOf({ attachments: [{ id: 'a', name: 'a.pdf', size: 1, mimeType: 'application/pdf', path: 'message-files/u/a.pdf' }] }).length, 1);
});
