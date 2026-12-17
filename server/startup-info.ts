import { styleText } from 'node:util';
import { ADMIN_PIN, AI, DATA_DIR, PORT, PROD, PUBLIC_URL, USER_PIN } from './config';
import { aiState, totalUsed } from './ai';
import { DB_FILE, db, getSetting } from './db';
import { isLocalhost, lanAddresses } from './util';

type Row = [name: string, value: string | number, note?: string];

/** An address without a user name, password or query: some people put a key there. */
function safeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch {
    return '(not a valid address)';
  }
}

/** "default" beside a value nobody set. */
const byDefault = (name: string) => (process.env[name] ? undefined : 'default');

function warnings(lan: string[]): string[] {
  const out: string[] = [];
  if (!ADMIN_PIN) out.push('ADMIN_PIN is not set: no voting, hiding scenes or Christmas surprise. Set 6 digits.');
  if (USER_PIN && !ADMIN_PIN) out.push('USER_PIN is set but ADMIN_PIN is not: nobody can log in on the wall, so its QR code cannot carry the PIN.');
  if (AI && !USER_PIN) out.push('The built-in AI is on without a USER_PIN: anyone who finds the address can use up its generations.');
  if (AI && aiState() === 'off') out.push('The built-in AI was switched off on the wall. Switch it on in the side menu of the logged-in wall.');
  if (AI && totalUsed() >= AI.maxTotal) out.push('All AI generations are used up. Raise AI_MAX_TOTAL.');
  if (PUBLIC_URL && isLocalhost(PUBLIC_URL)) out.push('PUBLIC_URL is localhost: phones cannot open the QR code.');
if (!PUBLIC_URL && !lan[0]) out.push('No network address found: phones cannot open this computer. Connect it to the Wi-Fi or set PUBLIC_URL.');
  if (!PUBLIC_URL && lan[1]) out.push(`This computer has several addresses. If phones cannot open ${lan[0]}, set PUBLIC_URL to another one.`);
  return out;
}

/** What `npm start` prints: where to go, every setting, what is in the database. Never a PIN or a key, only if it is set. */
export function printStartupInfo(): void {
  const lan = lanAddresses();
  const n = (sql: string) => Number((db.prepare(sql).get() as { n: number }).n);
  const scenes = n(`SELECT COUNT(*) AS n FROM scenes`);
  const hidden = n(`SELECT COUNT(*) AS n FROM scenes WHERE hidden = 1`);

  // In development Vite serves the web app. On Fly the machine's own IP is of no use to anyone.
  const uiPort = PROD ? PORT : 5173;
  const byIp = process.env.FLY_APP_NAME ? [] : (lan.length ? lan : ['localhost']).map((ip) => `http://${ip}:${uiPort}`);
  const addresses = [...new Set([...(PUBLIC_URL ? [safeUrl(PUBLIC_URL)] : []), ...byIp])];
  const open: Row[] = addresses.flatMap((a): Row[] => {
    const note = PUBLIC_URL && a === safeUrl(PUBLIC_URL) ? 'PUBLIC_URL' : undefined;
    return [['User UI', a, note], ['Admin UI (wall)', `${a}/wall`, note]];
  });
  const server: Row[] = [
    ['Mode', PROD ? 'production' : 'development'],
    ['Node', process.version],
    ['PORT', PORT, byDefault('PORT')],
    ['DATA_DIR', DATA_DIR, byDefault('DATA_DIR')],
    ['PUBLIC_URL', PUBLIC_URL ? safeUrl(PUBLIC_URL) : 'not set', PUBLIC_URL ? undefined : 'the QR code uses the address of the wall, or the network IP for localhost'],
  ];
  const access: Row[] = [
    ['ADMIN_PIN', ADMIN_PIN ? 'set' : 'not set', ADMIN_PIN ? undefined : 'admin login is off'],
    ['USER_PIN', USER_PIN ? 'set' : 'not set', USER_PIN ? 'needed to join' : 'anyone can join'],
  ];
  const ai: Row[] = AI
    ? [
        ['AI_PROVIDER', AI.provider],
        ['AI_MODEL', AI.model, byDefault('AI_MODEL')],
        ['AI_API_KEY', AI.apiKey ? 'set' : 'not set'],
        ['AI_BASE_URL', AI.baseUrl ? safeUrl(AI.baseUrl) : "the provider's own", byDefault('AI_BASE_URL')],
        ['AI_MAX_PER_SCENE', AI.maxPerScene, byDefault('AI_MAX_PER_SCENE')],
        ['AI_MAX_TOTAL', AI.maxTotal, byDefault('AI_MAX_TOTAL')],
        ['AI_MAX_PARALLEL', AI.maxParallel, byDefault('AI_MAX_PARALLEL')],
        ['AI_EFFORT', AI.effort ?? "the model's own", byDefault('AI_EFFORT')],
        ['AI_MAX_OUTPUT_TOKENS', AI.maxOutputTokens, byDefault('AI_MAX_OUTPUT_TOKENS')],
      ]
    : [['AI_PROVIDER', 'not set', 'the AI buttons are disabled']];
  const data: Row[] = [
    ['Database', DB_FILE],
    ['Scenes', scenes, hidden ? `${hidden} hidden` : undefined],
    ['Voting', getSetting('vote_state') ?? 'closed'],
    ...(AI ? [['AI generations', `${totalUsed()} of ${AI.maxTotal} used`] as Row] : []),
  ];

  const lines = ['', styleText('bold', 'Christmas Screensaver is running')];
  for (const [title, rows] of [['Open', open], ['Server', server], ['Access', access], ['Built-in AI', ai], ['Data', data]] as const) {
    lines.push('', styleText('bold', title));
    for (const [name, value, note] of rows) lines.push(`  ${name.padEnd(22)}${value}${note ? styleText('dim', `  (${note})`) : ''}`);
  }
  console.log(lines.join('\n'));
  const warn = warnings(lan);
  if (warn.length) console.warn(['', styleText(['bold', 'yellow'], 'Warnings', { stream: process.stderr }), ...warn.map((w) => `  - ${w}`)].join('\n'));
  console.log('');
}
