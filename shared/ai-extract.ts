// Pull the useful part out of an AI's answer (markdown fences, prose around it, `(t,i,x,y) =>` prefixes). Used by the
// Paste box (web) and by the built-in AI (server/ai.ts).

/** Contents of every ``` fenced block (language tag dropped). An unterminated last fence counts too. */
function fencedBlocks(text: string): string[] {
  const out: string[] = [];
  const re = /```[^\n`]*\n([\s\S]*?)(?:```|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[1]);
  return out;
}

/** The first `<svg ...>...</svg>` (or self-closing svg) in the text, or null. */
export function extractSvg(text: string): string | null {
  const start = text.search(/<svg[\s>/]/i);
  if (start < 0) return null;
  const end = text.toLowerCase().lastIndexOf('</svg>');
  if (end > start) return text.slice(start, end + 6).trim();
  const self = /<svg[^>]*\/>/i.exec(text.slice(start));
  if (self) return self[0];
  return text.slice(start).trim(); // unterminated: let the parser complain
}

function stripOuterTicks(s: string): string {
  let t = s.trim();
  const m = /^(`{1,3})([\s\S]*?)\1$/.exec(t);
  if (m) t = m[2].trim();
  return t;
}

/** Code: the fenced block that defines draw(), else the whole text without fences. */
export function extractCode(text: string): string {
  const blocks = fencedBlocks(text);
  const withDraw = blocks.filter((b) => /\bdraw\b/.test(b));
  if (withDraw.length) return withDraw[0].trim();
  if (blocks.length === 1) return blocks[0].trim();
  return text.replace(/```[^\n`]*\n?/g, '').trim();
}

const ARROW_RE = /^\(?\s*t\s*(?:,\s*i\s*(?:,\s*x\s*(?:,\s*y\s*)?)?)?\)?\s*=>\s*/;

/** A tixy expression out of a pasted answer, or null if the text does not look like one. */
export function extractTixy(text: string): string | null {
  const blocks = fencedBlocks(text);
  let s = blocks.length ? blocks[0].trim() : text.trim();
  if (!blocks.length) {
    // one `inline code` span inside a sentence is the answer
    const inline = [...text.matchAll(/`([^`\n]+)`/g)];
    s = inline.length === 1 ? inline[0][1].trim() : stripOuterTicks(s);
  }
  s = s.replace(/^(?:const|let|var)\s+\w+\s*=\s*/, '').trim();
  const arrow = ARROW_RE.exec(s);
  if (arrow) {
    s = s.slice(arrow[0].length).trim();
    const body = /^\{\s*return\s+([\s\S]*?);?\s*\}\s*;?$/.exec(s);
    if (body) s = body[1].trim();
  }
  s = s.replace(/;\s*$/, '').trim();
  if (!s || s.length > 4000) return null;
  if (/^function\b/.test(s)) return null;
  if (!/[()+\-*/%<>?:=!&|]/.test(s) && !/^[txyi]$/.test(s)) return null;
  if (!/(^|[^\w.$])[tixy](?![\w$])/.test(s)) return null;
  // prose: three plain words in a row
  if (/[A-Za-z]{2,}\s+[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(s.replace(/\b(return|typeof|in|of|instanceof)\b/g, ''))) return null;
  return s;
}
