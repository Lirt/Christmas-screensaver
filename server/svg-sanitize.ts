// SVG sanitiser (docs/spec/architecture.md) and the GET /svg/:itemId/:rev.svg route.
//
// Approach: parse as XML with @xmldom/xmldom, then REBUILD the markup from scratch with our own serialiser, keeping
// only allowlisted elements and safe attributes. Output elements are always un-prefixed in the SVG namespace, so
// namespace tricks (prefixes, foreign namespaces, inkscape/sodipodi cruft) cannot survive. As a second line of
// defence the route serves the file with a locked-down CSP and clients render it through <img>, where no script runs.
import type { Express } from 'express';
import { DOMParser } from '@xmldom/xmldom';
import { MAX_SVG_BYTES, MAX_SVG_ELEMENTS } from '@shared';
import { db } from './db';
import { StaticCache, staticSvg, wantsStatic } from './svg-static';

export type SanitizeResult = { ok: true; svg: string; warnings: string[] } | { ok: false; errors: string[] };

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

const ALLOWED = new Set(
  (
    'svg g defs symbol use rect circle ellipse line polyline polygon path text tspan textPath title desc style ' +
    'linearGradient radialGradient stop pattern clipPath mask marker filter image ' +
    'feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap ' +
    'feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode ' +
    'feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence ' +
    'animate animateTransform animateMotion set mpath'
  ).split(/\s+/),
);

const SAFE_DATA_HREF = /^data:image\/(png|jpeg|gif);base64,[A-Za-z0-9+/=\s]*$/i;
// Filter parameters that can make the browser burn CPU/RAM (the wall renders every scene): clamp them.
const MAX_BLUR = 50;
const MAX_OCTAVES = 4;
const MAX_MORPH_RADIUS = 20;
const MAX_CONVOLVE_ORDER = 5;
const MAX_DEPTH = 64;

const clampNumbers = (v: string, max: number, min = 0): string =>
  v.replace(/-?\d*\.?\d+(?:e[+-]?\d+)?/gi, (n) => String(Math.min(max, Math.max(min, Number(n)))));

/** The clamped value for an attribute of a filter element, or null if the attribute is not one we clamp. */
function clampFilterAttr(el: string, name: string, value: string): string | null {
  if ((el === 'feGaussianBlur' || el === 'feDropShadow') && name === 'stdDeviation') return clampNumbers(value, MAX_BLUR);
  if (el === 'feTurbulence' && name === 'numOctaves') return clampNumbers(value, MAX_OCTAVES);
  if (el === 'feMorphology' && name === 'radius') return clampNumbers(value, MAX_MORPH_RADIUS);
  if (el === 'feConvolveMatrix' && name === 'order') return clampNumbers(value, MAX_CONVOLVE_ORDER, 1);
  if (el === 'feDisplacementMap' && name === 'scale') return clampNumbers(value, 200, -200);
  return null;
}

const ATTR_NAME = /^[A-Za-z_][\w.-]*$/;

const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/**
 * Cleans CSS text or an attribute value: removes comments, backslash escapes (used to hide `url(`), `@import`, and
 * every url(...) that does not point to a local `#fragment`.
 */
export function cleanCss(input: string): string {
  // Removing a piece can glue the rest into a new one (`@imp@import;ort`), so repeat until nothing changes.
  let cur = input;
  for (let i = 0; i < 10; i++) {
    const next = cleanCssOnce(cur);
    if (next === cur) return cur;
    cur = next;
  }
  return cleanCssOnce(cur).replace(/@import|url\s*\(/gi, ''); // still changing after 10 rounds: hostile, cut the keywords
}

function cleanCssOnce(input: string): string {
  let s = input.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\\/g, '');
  s = s.replace(/@import\b[^;]*;?/gi, '');
  s = s.replace(/(?:expression|image-set|src|-moz-binding|behavior)\s*\([^)]*\)?/gi, 'none');
  let out = '';
  let i = 0;
  const re = /url\s*\(/gi;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    out += s.slice(i, m.index);
    const close = s.indexOf(')', re.lastIndex);
    if (close === -1) {
      i = s.length; // unterminated: drop the rest
      break;
    }
    const inner = s.slice(re.lastIndex, close).trim().replace(/^['"]|['"]$/g, '').trim();
    out += inner.startsWith('#') ? `url(${inner})` : 'none';
    i = close + 1;
    re.lastIndex = i;
  }
  return out + s.slice(i);
}

type XAttr = { name: string; localName: string; namespaceURI: string | null; prefix: string | null; value: string };
type XNode = {
  nodeType: number;
  nodeName: string;
  localName?: string | null;
  namespaceURI?: string | null;
  prefix?: string | null;
  nodeValue?: string | null;
  data?: string;
  attributes?: ArrayLike<XAttr>;
  childNodes?: ArrayLike<XNode>;
};

class Budget {
  elements = 0;
  dropped = new Map<string, number>();
  note(what: string) {
    this.dropped.set(what, (this.dropped.get(what) ?? 0) + 1);
  }
}

function tooMany(b: Budget): never {
  b.elements = Infinity;
  throw new Error(`more than ${MAX_SVG_ELEMENTS} elements`);
}

/** Returns the cleaned attribute as `name="value"` or null to drop it. */
function cleanAttr(el: string, a: XAttr, b: Budget): string | null {
  const qname = a.name;
  const local = a.localName || qname.replace(/^.*:/, '');
  const prefix = a.prefix ?? (qname.includes(':') ? qname.split(':')[0] : null);
  if (qname === 'xmlns' || prefix === 'xmlns') return null; // we write our own declarations
  let name: string;
  if (!prefix) {
    name = local;
  } else if (a.namespaceURI === XLINK_NS || prefix === 'xlink') {
    if (local !== 'href') return null;
    name = 'xlink:href';
  } else if (a.namespaceURI === XML_NS || prefix === 'xml') {
    if (local !== 'space' && local !== 'lang') return null;
    name = `xml:${local}`;
  } else {
    return null; // inkscape:, sodipodi:, any foreign namespace
  }
  if (!ATTR_NAME.test(local) || /^on/i.test(local)) {
    if (/^on/i.test(local)) b.note(`${qname} attribute`);
    return null;
  }
  let value = a.value;
  if (local === 'href') {
    value = value.trim();
    if (!(value.startsWith('#') || SAFE_DATA_HREF.test(value))) {
      b.note('external href');
      return null;
    }
  } else if (/url\s*\(|@import|\\|expression|image-set|src\s*\(|-moz-binding|behavior|\/\*/i.test(value)) {
    const cleaned = cleanCss(value);
    if (cleaned !== value) b.note('external url()');
    value = cleaned;
  }
  if (/^\s*(javascript|vbscript|data:text)/i.test(value)) {
    b.note(`${qname} script URL`);
    return null;
  }
  const clamped = clampFilterAttr(el, local, value);
  if (clamped !== null && clamped !== value) {
    b.note(`clamped ${el} ${local}`);
    value = clamped;
  }
  return `${name}="${escAttr(value)}"`;
}

function serialise(node: XNode, b: Budget, isRoot: boolean, extraRootAttrs: string, depth = 0): string {
  if (depth > MAX_DEPTH) throw new Error(`elements are nested more than ${MAX_DEPTH} levels deep`);
  const local = node.localName || node.nodeName.replace(/^.*:/, '');
  if (++b.elements > MAX_SVG_ELEMENTS) tooMany(b);
  const attrs: string[] = [];
  const attributes = node.attributes ?? [];
  for (let i = 0; i < attributes.length; i++) {
    const out = cleanAttr(local, attributes[i], b);
    if (out) attrs.push(out);
  }
  let body = '';
  const kids = node.childNodes ?? [];
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (c.nodeType === 1) {
      const cl = c.localName || c.nodeName.replace(/^.*:/, '');
      const ns = c.namespaceURI;
      if (ns && ns !== SVG_NS) {
        b.note(`<${c.nodeName}> element`);
        continue;
      }
      if (!ALLOWED.has(cl)) {
        b.note(`<${cl}> element`);
        continue;
      }
      if (/^(animate|animateTransform|animateMotion|set)$/.test(cl)) {
        // SMIL could set an href or an event handler at runtime. Drop animations that target them.
        const target = Array.from(c.attributes ?? []).find((a) => a.name === 'attributeName')?.value ?? '';
        if (/href|^\s*on/i.test(target)) {
          b.note(`<${cl}> targeting ${target}`);
          continue;
        }
      }
      body += serialise(c, b, false, '', depth + 1);
    } else if (c.nodeType === 3 || c.nodeType === 4) {
      let text = c.nodeValue ?? c.data ?? '';
      if (local === 'style') text = cleanCss(text);
      body += escText(text);
    } // comments, processing instructions: dropped
  }
  const head = `${local}${isRoot ? extraRootAttrs : ''}${attrs.length ? ' ' + attrs.join(' ') : ''}`;
  return body ? `<${head}>${body}</${local}>` : `<${head}/>`;
}

function px(v: string | null | undefined): number | null {
  if (!v) return null;
  const m = /^\s*([0-9]*\.?[0-9]+)\s*(px|pt|em|mm|cm|in)?\s*$/i.exec(v);
  const n = m ? parseFloat(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function sanitizeSvg(markup: unknown): SanitizeResult {
  if (typeof markup !== 'string' || !markup.trim()) return { ok: false, errors: ['empty SVG'] };
  const bytes = Buffer.byteLength(markup, 'utf8');
  if (bytes > MAX_SVG_BYTES) return { ok: false, errors: [`SVG is ${bytes} bytes, the limit is ${MAX_SVG_BYTES}`] };
  let src = markup.replace(/^﻿/, '');
  if (/<!ENTITY/i.test(src)) return { ok: false, errors: ['DTD entities are not allowed'] };
  src = src.replace(/<!DOCTYPE[^>[]*>/gi, '');
  if (/<!DOCTYPE/i.test(src)) return { ok: false, errors: ['DOCTYPE with an internal subset is not allowed'] };

  // LLM-made SVGs often use xlink:href without declaring the prefix. Declare it instead of failing.
  if (/\bxlink:/.test(src) && !/xmlns:xlink\s*=/.test(src)) {
    src = src.replace(/<((?:[A-Za-z_][\w.-]*:)?svg)\b/, `<$1 xmlns:xlink="${XLINK_NS}"`);
  }

  const parseErrors: string[] = [];
  let doc;
  try {
    doc = new DOMParser({
      onError: (level: string, msg: string) => {
        if (level !== 'warning') parseErrors.push(msg);
      },
    }).parseFromString(src, 'image/svg+xml');
  } catch (e) {
    if (e instanceof RangeError) return { ok: false, errors: [`elements are nested more than ${MAX_DEPTH} levels deep`] };
    return { ok: false, errors: [`not valid XML: ${(e as Error).message.split('\n')[0]}`] };
  }
  if (parseErrors.length) return { ok: false, errors: [`not valid XML: ${parseErrors[0].split('\n')[0]}`] };
  const root = doc?.documentElement as unknown as XNode | null;
  if (!root) return { ok: false, errors: ['no root element'] };
  const rootLocal = root.localName || root.nodeName.replace(/^.*:/, '');
  if (rootLocal !== 'svg' || (root.namespaceURI && root.namespaceURI !== SVG_NS)) {
    return { ok: false, errors: ['the root element must be <svg>'] };
  }

  const b = new Budget();
  let out: string;
  try {
    // Root attributes: viewBox is added when missing (from width/height, else 0 0 100 100).
    const hasViewBox = Array.from(root.attributes ?? []).some((a) => a.name === 'viewBox');
    let extra = ` xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}"`;
    if (!hasViewBox) {
      const get = (n: string) => Array.from(root.attributes ?? []).find((a) => a.name === n)?.value;
      const w = px(get('width'));
      const h = px(get('height'));
      extra += w && h ? ` viewBox="0 0 ${w} ${h}"` : ' viewBox="0 0 100 100"';
    }
    out = serialise(root, b, true, extra);
  } catch (e) {
    if (e instanceof RangeError) return { ok: false, errors: [`elements are nested more than ${MAX_DEPTH} levels deep`] };
    return { ok: false, errors: [(e as Error).message] };
  }
  if (Buffer.byteLength(out, 'utf8') > MAX_SVG_BYTES) return { ok: false, errors: [`sanitised SVG is larger than ${MAX_SVG_BYTES} bytes`] };
  const warnings = [...b.dropped].map(([what, n]) => `${what.startsWith('clamped ') ? '' : 'removed '}${what}${n > 1 ? ` (x${n})` : ''}`);
  return { ok: true, svg: out, warnings };
}

const getSvg = db.prepare(`SELECT body FROM svgs WHERE item_id = ? AND rev = ?`);

export function register(app: Express): void {
  const stills = new StaticCache(400);
  // Express 5 (path-to-regexp 8): `:rev` stops at the `.`, so `/svg/abc/12.svg` gives rev "12".
  app.get('/svg/:itemId/:rev.svg', (req, res) => {
    const rev = Number(req.params.rev);
    const row = Number.isInteger(rev) ? (getSvg.get(req.params.itemId, rev) as { body: string } | undefined) : undefined;
    if (!row) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.set({
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
      'X-Content-Type-Options': 'nosniff',
    });
    // ?static=1: the same picture without its animations (svg-static.ts). Same immutable caching: a rev never changes.
    const still = wantsStatic(req.query.static);
    res.send(still ? stills.get(`${req.params.itemId}/${rev}`, () => staticSvg(row.body)) : row.body);
  });
}
