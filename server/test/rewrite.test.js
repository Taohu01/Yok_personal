// "เรียบเรียงเป็นภาษาทางการ": the request sent to Claude and how replies/errors come back.
// Uses a fake client: no network, no API key, no cost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { rewriteFormal, MODEL, MAX_INPUT } from '../rewrite.js';

const fake = (reply) => {
  const calls = [];
  return {
    calls,
    messages: {
      create: async (params) => {
        calls.push(params);
        if (reply instanceof Error) throw reply;
        return reply;
      },
    },
  };
};
const ok = (text, stop_reason = 'end_turn') => ({ stop_reason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] });

test('sends the notes to Haiku 5.5 as data and returns only the text', async () => {
  const c = fake(ok('  1. ดำเนินการจัดส่งสินค้าให้สาขาทดสอบเรียบร้อยแล้ว\n'));
  const out = await rewriteFormal('  วันนี้ส่งของสาขาทดสอบละ  ', c);
  assert.equal(out, '1. ดำเนินการจัดส่งสินค้าให้สาขาทดสอบเรียบร้อยแล้ว');
  const [p] = c.calls;
  assert.equal(p.model, MODEL);
  assert.equal(MODEL, 'claude-haiku-5-5');
  assert.equal(p.output_config.effort, 'low');
  assert.equal(p.thinking, undefined, 'thinking left at the model default');
  assert.equal(p.temperature, undefined, 'no sampling params');
  assert.equal(p.messages[0].content, '<summary>\nวันนี้ส่งของสาขาทดสอบละ\n</summary>');
  assert.match(p.system, /Keep every fact exactly/);
});

test('empty or oversized notes never reach Claude', async () => {
  const c = fake(ok('x'));
  await assert.rejects(rewriteFormal('   ', c), /ยังไม่มีข้อความ/);
  await assert.rejects(rewriteFormal('ก'.repeat(MAX_INPUT + 1), c), /ยาวเกิน/);
  assert.equal(c.calls.length, 0);
});

test('refusals, cut-off replies and API errors become plain Thai messages', async () => {
  await assert.rejects(rewriteFormal('ทดสอบ', fake({ stop_reason: 'refusal', content: [] })), /ไม่เรียบเรียง/);
  await assert.rejects(rewriteFormal('ทดสอบ', fake(ok('ครึ่ง', 'max_tokens'))), /ถูกตัด/);
  await assert.rejects(rewriteFormal('ทดสอบ', fake(ok('   '))), /ไม่ได้ส่งข้อความ/);
  await assert.rejects(rewriteFormal('ทดสอบ', fake(new Anthropic.APIConnectionError({ message: 'down' }))), /อินเทอร์เน็ต/);
  await assert.rejects(rewriteFormal('ทดสอบ', fake(new Anthropic.CredentialsError('no key'))), /API key/);
});
