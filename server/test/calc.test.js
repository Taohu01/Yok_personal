import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, press, prettyExpr } from '../../client/src/lib/calc.js';

const typed = (keys) => keys.reduce((s, k) => press(s, k), { expr: '', fresh: false });

test('× and ÷ come before + and −', () => {
  assert.deepEqual(evaluate('2+3×4'), { value: 14 });
  assert.deepEqual(evaluate('100−20÷4'), { value: 95 });
  assert.deepEqual(evaluate('0.1+0.2'), { value: 0.3 });
  assert.deepEqual(evaluate('1,500×3'), { value: 4500 });
});

test('percent works like a desk calculator', () => {
  assert.deepEqual(evaluate('200+10%'), { value: 220 });
  assert.deepEqual(evaluate('200−10%'), { value: 180 });
  assert.deepEqual(evaluate('50×10%'), { value: 5 });
  assert.deepEqual(evaluate('7%'), { value: 0.07 });
});

test('negative numbers, a trailing operator, and errors', () => {
  assert.deepEqual(evaluate('−5+2'), { value: -3 });
  assert.deepEqual(evaluate('10×−2'), { value: -20 });
  assert.deepEqual(evaluate('12+'), { value: 12 });
  assert.equal(evaluate('5÷0').error, 'หารด้วยศูนย์ไม่ได้');
  assert.ok(evaluate('5+×2').error);
});

test('keys build the expression and = carries on from the result', () => {
  let s = typed(['1', '5', '0', '0', '×', '3', '=']);
  assert.equal(s.expr, '4500');
  assert.deepEqual(s.done, { expr: '1500×3', value: 4500 });
  assert.equal(press(s, '+').expr, '4500+'); // an operator continues
  assert.equal(press(s, '7').expr, '7'); // a digit starts over
  assert.equal(typed(['5', '+', '×']).expr, '5×'); // a second operator replaces the first
  assert.equal(typed(['0', '0', '7']).expr, '7');
  assert.equal(typed(['.', '5', '.', '2']).expr, '0.52');
  assert.equal(typed(['9', '⌫', '⌫']).expr, '');
  assert.equal(typed(['8', '÷', '0', '=']).error, 'หารด้วยศูนย์ไม่ได้');
});

test('the expression shows thousands separators', () => {
  assert.equal(prettyExpr('1234567.50×12'), '1,234,567.50×12');
});
