// Compile checks for code and tixy from agents (mcp.ts) and the built-in AI (ai.ts). They never run user code.
import vm from 'node:vm';
import { MAX_CODE_BYTES, MAX_TIXY_EXPR_CHARS } from '@shared';

function syntaxMessage(e: unknown, lineOffset = 0): string {
  const err = e as Error;
  const stack = String(err.stack ?? '');
  const m = /^item\.js:(\d+)\n(.*)\n/m.exec(stack);
  const msg = err.message;
  if (m) return `Syntax error at line ${Math.max(1, Number(m[1]) - lineOffset)}: ${msg} (near: ${m[2].trim().slice(0, 100)})`;
  return `Syntax error: ${msg}`;
}

/** Compile-only check of a `draw` program. Returns an error message or null. */
export function checkCode(code: string): string | null {
  const bytes = Buffer.byteLength(code, 'utf8');
  if (bytes > MAX_CODE_BYTES) return `Code is ${bytes} bytes, the limit is ${MAX_CODE_BYTES}.`;
  if (!code.trim()) return 'Code is empty.';
  try {
    new vm.Script(`${code}\n;typeof draw`, { filename: 'item.js' });
  } catch (e) {
    const hint = /\b(import|export)\b/.test(code) ? ' Do not use import/export: write plain top-level code and function draw(ctx, t, w, h).' : '';
    return syntaxMessage(e) + hint;
  }
  if (!/\bfunction\s+draw\b|\b(?:const|let|var)\s+draw\b|(?:^|[^.\w])draw\s*=[^=]/m.test(code)) {
    return 'The code must define function draw(ctx, t, w, h). See get_guide topic "code".';
  }
  return null;
}

/** Compile-only check of a tixy expression. Returns an error message or null. */
export function checkTixy(expr: string): string | null {
  if (!expr.trim()) return 'Expression is empty.';
  if (expr.length > MAX_TIXY_EXPR_CHARS) return `Expression is ${expr.length} characters, the limit is ${MAX_TIXY_EXPR_CHARS}.`;
  if (/^\s*(\(?\s*t\s*(,\s*\w+\s*)*\)?\s*=>|function\b)/.test(expr)) {
    return 'Give only the expression body (it uses t, i, x, y directly), not a function or arrow function. Example: sin(t + x/3) * cos(y/3 + t).';
  }
  try {
    new vm.Script(`(function (t, i, x, y) { with (Math) { return (\n${expr}\n); } })`, { filename: 'item.js' });
  } catch (e) {
    return `Syntax error in the expression: ${(e as Error).message}. It must be ONE expression using t, i, x, y (Math functions are in scope), e.g. sin(t + x/3). See get_guide topic "tixy".`;
  }
  return null;
}
