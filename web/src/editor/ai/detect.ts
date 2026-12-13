// "Paste SVG / code": find out what the user pasted and pull the useful part out of chatbot answers
// (markdown fences, prose around it, `(t,i,x,y) =>` prefixes). TECH-PLAN §7 "Without an agent".
import { MAX_CODE_BYTES, MAX_SVG_BYTES, MAX_TIXY_EXPR_CHARS } from '@shared';

export type Detected =
  | { type: 'svg'; svg: string; name: string; w: number; h: number; error?: string }
  | { type: 'code'; code: string; name: string; error?: string }
  | { type: 'tixy'; expr: string; name: string; error?: string }
  | { type: 'none'; hint: string };

const bytes = (s: string) => new TextEncoder().encode(s).length;

/** Contents of every ``` fenced block (language tag dropped). An unterminated last fence counts too. */
export function fencedBlocks(text: string): string[] {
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

/** Reads the viewBox (or width/height) to get the picture's aspect. Returns an error if it is not parseable XML. */
export function svgSize(svg: string): { w: number; h: number; title?: string; error?: string } {
  try {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const err = doc.querySelector('parsererror');
    const root = doc.documentElement;
    if (err || !root || root.localName.toLowerCase() !== 'svg') {
      const msg = err?.textContent?.split('\n').find((l) => l.trim() && !/^this page contains/i.test(l.trim()))?.trim();
      return { w: 100, h: 100, error: `That SVG is not valid: ${(msg ?? 'could not read it').slice(0, 120)}` };
    }
    let w = 0;
    let h = 0;
    const vb = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      w = vb[2];
      h = vb[3];
    } else {
      w = parseFloat(root.getAttribute('width') ?? '') || 0;
      h = parseFloat(root.getAttribute('height') ?? '') || 0;
    }
    if (!(w > 0 && h > 0)) {
      w = 100;
      h = 100;
    }
    const title = doc.querySelector('title')?.textContent?.trim();
    return { w, h, title: title || undefined };
  } catch {
    return { w: 100, h: 100, error: 'That SVG could not be read.' };
  }
}

/** Decide what the pasted text is. Order: svg, code, tixy. */
export function detectPaste(text: string): Detected {
  const raw = text.trim();
  if (!raw) return { type: 'none', hint: 'Paste what your chatbot answered: an SVG picture, a draw() program or a tixy expression.' };

  const svg = extractSvg(raw);
  if (svg) {
    const size = svgSize(svg);
    const tooBig = bytes(svg) > MAX_SVG_BYTES ? `That SVG is too big (max ${Math.round(MAX_SVG_BYTES / 1024)} KB).` : undefined;
    return { type: 'svg', svg, name: size.title?.slice(0, 40) || 'Pasted picture', w: size.w, h: size.h, error: size.error ?? tooBig };
  }

  if (/\bfunction\s+draw\b|\bdraw\s*=\s*(?:function|\(|\w+\s*=>)|\b(?:const|let|var)\s+draw\b/.test(raw)) {
    const code = extractCode(raw);
    const error = !code
      ? 'Nothing to run here.'
      : bytes(code) > MAX_CODE_BYTES
        ? `That code is too long (max ${Math.round(MAX_CODE_BYTES / 1024)} KB).`
        : /\b(?:import|export)\s/.test(code)
          ? 'Remove import / export: plain code and function draw(ctx, t, w, h) only.'
          : undefined;
    return { type: 'code', code, name: 'Pasted code', error };
  }

  const expr = extractTixy(raw);
  if (expr) {
    return {
      type: 'tixy',
      expr,
      name: 'Pasted tixy',
      error: expr.length > MAX_TIXY_EXPR_CHARS ? `That expression is too long (max ${MAX_TIXY_EXPR_CHARS} characters).` : undefined,
    };
  }
  return {
    type: 'none',
    hint: 'This does not look like an SVG (<svg ...>), a program with function draw(ctx, t, w, h), or a tixy expression using t, i, x, y.',
  };
}
