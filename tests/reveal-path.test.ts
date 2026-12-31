import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REVEAL_IN_EXPLORER_COMMAND,
  revealFileInExplorer,
} from '../src/utils/revealPath.ts';

test('revealFileInExplorer ignores empty paths without invoking', async () => {
  let calls = 0;
  const invokeImpl = async () => {
    calls += 1;
  };
  assert.equal(await revealFileInExplorer(undefined, invokeImpl), false);
  assert.equal(await revealFileInExplorer(null, invokeImpl), false);
  assert.equal(await revealFileInExplorer('   ', invokeImpl), false);
  assert.equal(calls, 0);
});

test('revealFileInExplorer calls the opener plugin with the full path', async () => {
  let seenCommand = '';
  let seenArgs: Record<string, unknown> | undefined;
  const invokeImpl = async (command: string, args?: Record<string, unknown>) => {
    seenCommand = command;
    seenArgs = args;
  };
  const path = 'H:\\Project\\EVA04_HorizonLog\\EVA04_Repair_Report.md';
  assert.equal(await revealFileInExplorer(path, invokeImpl), true);
  assert.equal(seenCommand, REVEAL_IN_EXPLORER_COMMAND);
  assert.equal(seenCommand, 'plugin:opener|reveal_item_in_dir');
  assert.deepEqual(seenArgs, { paths: [path] });
});

test('revealFileInExplorer swallows failures and warns instead of throwing', async () => {
  const originalWarn = console.warn;
  let warned = false;
  console.warn = () => {
    warned = true;
  };
  try {
    const ok = await revealFileInExplorer('Z:\\missing\\gone.md', async () => {
      throw new Error('path does not exist');
    });
    assert.equal(ok, false);
    assert.equal(warned, true);
  } finally {
    console.warn = originalWarn;
  }
});
