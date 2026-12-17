import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BASES_INDEX_URL, LAYERS, NICKNAME_MAX, NICKNAME_MIN, NICKNAME_RE, USER_PIN_RE, baseLayerUrl, cleanNickname, type Item, type JoinResponse } from '@shared';
import { useSession } from '../session';
import { api, ApiError } from '../sync/api';
import { forgetSceneLocal } from '../sync/store';
import { Stage } from '../stage';
import { stillSrc } from '../stage/svgInfo';
import { Icon, Sheet, ToyButton, InstallOffer } from '../ui';
import { loadEditor, loadPhoneVote, prefetchWhenIdle } from '../lazy';
import { randomNickname } from './nicknames';
import { setUserPin, useUserPin } from './userPin';
import { Logo } from './Logo';
import './join.css';

/**
 * Join flow (docs/spec/product.md).
 *   no session           -> nickname screen (+ "name already has a scene" sheet)
 *   session, no baseId   -> base scene picker
 * App.tsx shows the editor as soon as the session has a baseId.
 */
export function JoinScreen() {
  const session = useSession((s) => s.session);
  // The editor is a separate chunk: fetch it while the person types a nickname, so it opens at once after "Join".
  useEffect(() => prefetchWhenIdle(async () => { await loadEditor(); await loadPhoneVote(); }, 600), []);
  if (session && !session.baseId) return <BasePicker />;
  return <NicknameStep />;
}

// ---------- shared bits ----------

interface BaseInfo {
  id: string;
  name: string;
  /** Short card caption (bases/index.json `blurb`). */
  blurb?: string;
}

const FALLBACK_BASES: BaseInfo[] = [
  { id: 'village', name: 'Snowy village' },
  { id: 'forest', name: 'Winter forest' },
  { id: 'workshop', name: 'Elf workshop' },
  { id: 'snowfield', name: 'Snowfield' },
];

/** Short card captions, for when bases/index.json has no `blurb`. */
const BASE_BLURB: Record<string, string> = {
  village: 'Roofs and chimneys',
  forest: 'Night pines, frozen lake',
  workshop: 'The North Pole factory',
  snowfield: 'Draw everything yourself',
};

function useBases(): BaseInfo[] {
  const [bases, setBases] = useState<BaseInfo[]>(FALLBACK_BASES);
  useEffect(() => {
    let alive = true;
    fetch(BASES_INDEX_URL)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((list: unknown) => {
        if (!alive || !Array.isArray(list)) return;
        const ok = list.filter((b): b is BaseInfo => !!b && typeof b.id === 'string' && typeof b.name === 'string');
        // These four first (village, forest, workshop, snowfield), unknown bases after.
        const rank = (id: string) => {
          const n = FALLBACK_BASES.findIndex((b) => b.id === id);
          return n < 0 ? 99 : n;
        };
        if (ok.length) setBases([...ok].sort((a, b) => rank(a.id) - rank(b.id)));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return bases;
}

/**
 * A base scene as plain static pictures: the four layer SVGs (still variant, no animation) stacked over the sky gradient.
 * Menus show images only: no <Stage>, no animation, no per-card render loop (docs/spec/architecture.md, Performance).
 */
function StaticBase({ baseId }: { baseId: string }) {
  // Cards in the picker's scroller: only the ones near the visible part hold their pictures (each base is ~300-800
  // SVG elements; 15 bases x 4 layers was ~5000 DOM nodes). Elsewhere (the big preview) always.
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(true);
  useEffect(() => {
    const el = ref.current;
    const root = el?.closest('.join-cards');
    if (!el || !root || typeof IntersectionObserver === 'undefined') return;
    setNear(false);
    const io = new IntersectionObserver((es) => setNear(es[es.length - 1]!.isIntersecting), { root, rootMargin: '60% 100% 60% 100%' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="join-preview__imgs">
      {near && LAYERS.map((l) => (
        <img
          key={`${baseId}/${l}`}
          className="join-preview__img"
          src={stillSrc(baseLayerUrl(baseId, l))}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={(e) => (e.currentTarget.style.display = 'none')}
        />
      ))}
    </div>
  );
}

/** A 16:9 box showing a base scene (and optionally a scene's items) with real layer art. */
function ScenePreview({
  baseId,
  items = [],
  label,
  className,
}: {
  baseId: string | null;
  items?: Item[];
  label?: string;
  className?: string;
}) {
  return (
    <div className={['join-preview', items.length || !baseId ? '' : 'join-preview--still', className].filter(Boolean).join(' ')}>
      {items.length || !baseId ? <Stage baseId={baseId} items={items} mode="grid" fit="cover" /> : <StaticBase baseId={baseId} />}
      {label && <div className="join-preview__label">{label}</div>}
    </div>
  );
}

/**
 * The big picker preview: when the base changes the new picture slides/fades in over the old one (~300ms) and the
 * name tag pops with a small burst of sparkles. Only opacity/transform animate.
 */
function SwapPreview({ baseId, label, className }: { baseId: string | null; label?: string; className?: string }) {
  const [layers, setLayers] = useState<{ id: string | null; n: number }[]>([{ id: baseId, n: 0 }]);
  useEffect(() => {
    setLayers((l) => (l[l.length - 1].id === baseId ? l : [...l.slice(-1), { id: baseId, n: l[l.length - 1].n + 1 }]));
  }, [baseId]);
  const top = layers[layers.length - 1];
  return (
    <div className={['join-preview join-preview--still', className].filter(Boolean).join(' ')}>
      {layers.map((l) => (
        <div
          key={l.n}
          className={`join-preview__layer${l.n > 0 && l === top ? ' is-in' : ''}`}
          onAnimationEnd={(e) => {
            if (e.animationName === 'join-layer-in') setLayers((cur) => (cur.length > 1 ? cur.slice(-1) : cur));
          }}
        >
          {l.id ? <StaticBase baseId={l.id} /> : null}
        </div>
      ))}
      {label && (
        <div key={top.n} className={`join-preview__label${top.n > 0 ? ' is-pop' : ''}`}>
          {label}
        </div>
      )}
      {label && top.n > 0 && (
        <span key={`b${top.n}`} className="join-preview__burst" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}

function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'pin_required' || e.code === 'wrong_pin' || e.code === 'pin_locked') return e.message;
    if (e.isNetwork) return "Can't reach the server. Check your Wi-Fi and tap the button to try again.";
    if (e.status === 400) return e.message && !/^HTTP \d+$/.test(e.message) ? e.message : 'That nickname does not work. Try another one.';
    if (e.status === 401 || e.status === 403 || e.status === 404)
      return 'Your scene was not found on the server. Tap "Log out" and join again.';
    if (e.status === 429) return 'Too many tries at once. Wait a moment and tap the button again.';
    if (e.status === 503) return 'The wall is full! Ask the host for help.';
    return 'Something went wrong on the server. Tap the button to try again.';
  }
  return 'Something went wrong. Tap the button to try again.';
}

function validateNickname(raw: string): string | null {
  const n = cleanNickname(raw);
  if (!n) return null; // empty: no message, button just stays disabled
  if (n.length < NICKNAME_MIN) return `Use at least ${NICKNAME_MIN} characters.`;
  if (n.length > NICKNAME_MAX) return `Keep it to ${NICKNAME_MAX} characters or fewer (now ${n.length}).`;
  if (!NICKNAME_RE.test(n)) return 'Letters, digits, spaces and - _ . & only, please.';
  return null;
}

function Header() {
  return (
    <h1 className="join-title">
      <Logo />
    </h1>
  );
}

function Hill() {
  return (
    <svg className="join-hill" viewBox="0 0 390 60" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 34Q100 6 195 28T390 20V60H0Z" fill="#FFFFFF" />
      <path d="M28 34L38 12L48 34ZM334 26L345 4L356 26Z" fill="#187A43" />
    </svg>
  );
}

// ---------- step 1: nickname ----------

function NicknameStep() {
  const setSession = useSession((s) => s.setSession);
  const removed = useSession((s) => s.removed);
  const dismissRemoved = useSession((s) => s.dismissRemoved);
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [team, setTeam] = useState<{ res: JoinResponse; items: Item[] | null } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The PIN field shows only to people who came without the QR code (or with an old PIN) to a server that wants one.
  const pin = useUserPin((s) => s.pin);
  const [askPin, setAskPin] = useState(false);
  const [typedPin, setTypedPin] = useState('');
  const pinRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (pin) return setAskPin(false); // also: scanned the code while this page was open
    let alive = true;
    api
      .joinInfo()
      .then((r) => alive && r.pinRequired && setAskPin(true))
      .catch(() => {}); // the join call itself says it when a PIN is missing
    return () => {
      alive = false;
    };
  }, [pin]);
  const typed = typedPin.replace(/\s+/g, '');

  const problem = validateNickname(name);
  const valid = cleanNickname(name).length > 0 && problem === null && (!askPin || USER_PIN_RE.test(typed));

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!valid || busy || team) return; // Enter behind the open team sheet must not re-submit
    setBusy(true);
    setError(null);
    try {
      const usePin = askPin ? typed : pin;
      const res = await api.join(cleanNickname(name), usePin ?? undefined);
      if (askPin) setUserPin(typed);
      if (res.isNew) {
        setSession({ nickname: res.scene.nickname, sceneId: res.scene.id, key: res.key, baseId: res.scene.baseId, tipsSeen: false });
        return;
      }
      setTeam({ res, items: null });
      // Best effort: show the team's scene and item count in the sheet.
      api
        .pollScene(res.scene.id, res.key, 0)
        .then((p) => setTeam((t) => (t && t.res === res ? { res, items: p.items } : t)))
        .catch(() => {});
    } catch (err) {
      setError(errorText(err));
      if (err instanceof ApiError && (err.code === 'pin_required' || err.code === 'wrong_pin')) {
        setUserPin(null);
        setAskPin(true);
        setTimeout(() => pinRef.current?.select(), 0);
      }
    } finally {
      setBusy(false);
    }
  };

  const joinTeam = () => {
    if (!team) return;
    const { scene, key } = team.res;
    setSession({ nickname: scene.nickname, sceneId: scene.id, key, baseId: scene.baseId, tipsSeen: false });
  };

  const pickAnother = () => {
    setTeam(null);
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  };

  const showProblem = touched && problem;
  return (
    <main className={`bg-phone join-screen join-screen--nick${askPin ? ' join-screen--pin' : ''}`}>
      <div className="join-body join-body--nick">
        <div className="join-col">
          <Header />
          <ScenePreview baseId="village" className="join-art" />
          <p className="join-tagline">Build a tiny Christmas scene. Tonight it plays on the big screen.</p>
        </div>
        <form className="join-col" onSubmit={submit} noValidate>
          <div className="toy-card join-nickcard">
            <label htmlFor="nick" className="join-label">
              Your nickname
            </label>
            <div className="join-nickrow">
              <input
                id="nick"
                ref={inputRef}
                className={`join-input${showProblem ? ' is-bad' : ''}`}
                value={name}
                autoComplete="off"
                autoCapitalize="words"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                placeholder="elf42"
                aria-invalid={showProblem ? true : undefined}
                aria-describedby="nick-msg"
                onChange={(e) => {
                  setName(e.target.value);
                  setTouched(true);
                  setError(null);
                  dismissRemoved();
                }}
              />
              <ToyButton
                variant="yellow"
                size="lg"
                iconOnly
                icon="dice"
                aria-label="Random nickname"
                onClick={() => {
                  setName(randomNickname(name));
                  setTouched(true);
                  setError(null);
                }}
              />
            </div>
            {askPin ? (
              <>
                <label htmlFor="user-pin" className="join-label join-label--pin">
                  PIN from the big screen
                </label>
                <div className="join-nickrow">
                  <input
                    id="user-pin"
                    ref={pinRef}
                    className="join-input join-input--pin"
                    value={typedPin}
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={11}
                    enterKeyHint="go"
                    placeholder="1234 5678"
                    aria-describedby="nick-msg"
                    onChange={(e) => {
                      setTypedPin(e.target.value.replace(/[^\d ]/g, ''));
                      setError(null);
                    }}
                  />
                </div>
              </>
            ) : null}
            <div id="nick-msg" className="join-msg" role="status" aria-live="polite">
              {showProblem ? (
                <span className="join-msg__bad">{problem}</span>
              ) : error ? (
                <span className="join-msg__bad">{error}</span>
              ) : removed ? (
                <span className="join-msg__bad">Your scene was removed by the organisers. Pick a nickname to start a fresh one!</span>
              ) : (
                <span className="join-msg__hint">
                  <TeamIcon />
                  {askPin ? 'Or scan the QR code: no PIN needed' : 'Same nickname = Same team/scene'}
                </span>
              )}
              {showProblem && error ? <span className="join-msg__bad"> {error}</span> : null}
            </div>
          </div>
          <ToyButton type="submit" variant={valid && !busy ? 'red' : 'disabled'} size="lg" block className="join-go" disabled={!valid || busy}>
            {busy ? 'One moment...' : "Let's go"}
            {!busy && <Icon name="chevron-right" size={24} strokeWidth={3} />}
          </ToyButton>
        </form>
      </div>
      <Hill />

      <InstallOffer idle={() => name === '' && document.activeElement !== inputRef.current} />
      <Sheet open={!!team} onClose={pickAnother} className="join-team-dialog" backdropClassName="join-team-backdrop">
        {team && (
          <div className="join-team">
            <ScenePreview baseId={team.res.scene.baseId} items={team.items ?? []} label={team.res.scene.nickname} />
            <h2 className="join-team__title">“{team.res.scene.nickname}” already has a scene</h2>
            <p className="join-team__meta">{teamMeta(team.res, team.items)}</p>
            <ToyButton variant="green-dark" size="lg" block autoFocus onClick={joinTeam}>
              <TeamIcon white />
              Join the team
            </ToyButton>
            <button type="button" className="join-outline" onClick={pickAnother}>
              Pick a different name
            </button>
          </div>
        )}
      </Sheet>
    </main>
  );
}

function teamMeta(res: JoinResponse, items: Item[] | null): string {
  const parts: string[] = [];
  // The join call itself counts this device as an editor: show only the others.
  const others = Math.max(0, res.editors - 1);
  if (others > 0) parts.push(`${others} ${others === 1 ? 'elf' : 'elves'} building now`);
  if (items) parts.push(items.length === 0 ? 'no items yet' : `${items.length} ${items.length === 1 ? 'item' : 'items'}`);
  const head = parts.join(' · ');
  const tail = 'Same name = same scene: you build it together.';
  return head ? `${head}. ${tail}` : tail;
}

function TeamIcon({ white }: { white?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={white ? '#fff' : 'currentColor'} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="toy-icon">
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M16 14.2c2.8.3 5 2.8 5 5.8" />
    </svg>
  );
}

// ---------- step 2: base scene ----------

function BasePicker() {
  const session = useSession((s) => s.session)!;
  const updateSession = useSession((s) => s.updateSession);
  const signOut = useSession((s) => s.signOut);
  const bases = useBases();
  const switchFrom = session.switchFrom;
  const [picked, setPicked] = useState(switchFrom ?? 'village');
  const [popped, setPopped] = useState<string | null>(null); // the card the user just tapped (plays its pop once)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Switch mode: how many items the scene has now (null = unknown yet or the fetch failed: counts as "has items").
  const [itemCount, setItemCount] = useState<number | null>(null);
  const current = useMemo(() => bases.find((b) => b.id === picked) ?? bases[0], [bases, picked]);
  const oldBase = useMemo(() => (switchFrom ? bases.find((b) => b.id === switchFrom) : undefined), [bases, switchFrom]);

  // Phones: the cards are one horizontal row. Arrows scroll it by about two cards and hide at the ends.
  const rowRef = useRef<HTMLDivElement>(null);
  const touchedRow = useRef(false);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const updateArrows = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);
  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    updateArrows();
    const ro = new ResizeObserver(updateArrows);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateArrows, bases]);
  // Change-background mode: the current card starts in view (until the user scrolls the row themselves).
  useEffect(() => {
    const el = rowRef.current;
    if (!el || !switchFrom || touchedRow.current) return;
    const card = el.querySelector<HTMLElement>(`[data-base="${switchFrom}"]`);
    if (!card) return;
    const box = el.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    el.scrollLeft += c.left - box.left - (box.width - c.width) / 2;
    updateArrows();
  }, [bases, switchFrom, updateArrows]);
  const scrollRow = (dir: -1 | 1) => {
    const el = rowRef.current;
    if (!el) return;
    touchedRow.current = true;
    el.scrollTo({ left: el.scrollLeft + dir * el.clientWidth * 0.85, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!switchFrom) return;
    const ctrl = new AbortController();
    api
      .pollScene(session.sceneId, session.key, 0, ctrl.signal)
      .then((p) => setItemCount(p.items.length))
      .catch(() => {}); // count stays unknown: treated as "has items"
    return () => ctrl.abort();
  }, [switchFrom, session.sceneId, session.key]);

  const goBack = () => updateSession({ baseId: switchFrom, switchFrom: undefined });

  const apply = async () => {
    if (busy || !current) return;
    setBusy(true);
    setError(null);
    try {
      await api.setBase(session.sceneId, session.key, current.id);
      // A real switch erased the scene on the server: drop this device's copy and queued ops too.
      if (switchFrom && switchFrom !== current.id) forgetSceneLocal(session.sceneId);
      setConfirming(false);
      updateSession({ baseId: current.id, switchFrom: undefined }); // App switches to the editor
    } catch (err) {
      if (err instanceof ApiError && err.status === 404 && err.code === 'not_found') {
        forgetSceneLocal(session.sceneId);
        useSession.getState().sceneRemoved(); // back to the nickname step with the "removed" note
        return;
      }
      setError(errorText(err));
      setBusy(false);
    }
  };

  const start = () => {
    if (busy || !current) return;
    if (!switchFrom) return void apply();
    if (current.id === switchFrom) return goBack(); // same background: nothing changes
    if (itemCount === 0) return void apply(); // nothing to lose
    setError(null);
    setConfirming(true); // has items, or we could not find out: warn
  };

  return (
    <main className="bg-phone join-screen join-screen--base">
      <div className="join-body join-body--base">
        <div className="join-col">
          <div className="join-topbar">
            {switchFrom ? (
              <>
                <div className="toy-pill join-namepill join-namepill--grow" title={session.nickname}>
                  <span className="join-avatar">{session.nickname.charAt(0).toUpperCase()}</span>
                  <span>{session.nickname}</span>
                </div>
                <button type="button" className="join-backbtn" onClick={signOut}>
                  Log out
                </button>
                <button type="button" className="join-backbtn" onClick={goBack}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button type="button" className="join-backbtn" aria-label="Back to nickname" onClick={signOut}>
                  Back
                </button>
                <div className="toy-pill join-namepill join-namepill--grow" title={session.nickname}>
                  <span className="join-avatar">{session.nickname.charAt(0).toUpperCase()}</span>
                  <span>Hi, {session.nickname}!</span>
                </div>
                <button type="button" className="join-backbtn" onClick={signOut}>
                  Log out
                </button>
              </>
            )}
          </div>
          <h1 className="join-h1">{switchFrom ? 'Change background' : 'Pick your scene'}</h1>
          <p className="join-sub">
            {switchFrom
              ? 'Pick a new background. Your current scene will be erased.'
              : "This is your background. Add stickers, lights and code on top. You can't switch later without destroying your scene."}
          </p>
          <SwapPreview baseId={current?.id ?? null} label={current?.name} className="join-bigpreview" />
        </div>
        <div className="join-col">
          <div className="join-carousel">
            <div
              ref={rowRef}
              className="join-cards"
              role="radiogroup"
              aria-label="Base scene"
              onScroll={updateArrows}
              onPointerDown={() => (touchedRow.current = true)}
              onWheel={() => (touchedRow.current = true)}
            >
              {bases.map((b) => {
                const on = b.id === current?.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-base={b.id}
                    className={`join-basecard${on ? ' is-on' : ''}${popped === b.id ? ' is-pop' : ''}`}
                    onClick={() => {
                      setPicked(b.id);
                      setPopped(b.id);
                    }}
                    onAnimationEnd={(e) => {
                      if (e.animationName === 'join-pop') setPopped((p) => (p === b.id ? null : p));
                    }}
                  >
                    <ScenePreview baseId={b.id} className="join-basecard__thumb" />
                    <span className="join-basecard__name">{b.name}</span>
                    {(b.blurb ?? BASE_BLURB[b.id]) && <span className="join-basecard__desc">{b.blurb ?? BASE_BLURB[b.id]}</span>}
                    {switchFrom === b.id && <span className="join-basecard__current">Current</span>}
                    {on && (
                      <>
                        <span className="join-basecard__sparkles" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        <span className="join-basecard__tick">
                          <Icon name="check" size={16} strokeWidth={3.4} />
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
            <button type="button" className="join-arrow join-arrow--left" aria-label="Show earlier scenes" disabled={!canLeft} tabIndex={canLeft ? 0 : -1} onClick={() => scrollRow(-1)}>
              <Icon name="chevron-left" size={20} strokeWidth={3.4} />
            </button>
            <button type="button" className="join-arrow join-arrow--right" aria-label="Show more scenes" disabled={!canRight} tabIndex={canRight ? 0 : -1} onClick={() => scrollRow(1)}>
              <Icon name="chevron-right" size={20} strokeWidth={3.4} />
            </button>
          </div>
          <div className="join-cta">
            <div className="join-msg join-msg--center" role="status" aria-live="polite">
              {error && !confirming && <span className="join-msg__bad">{error}</span>}
            </div>
            <ToyButton variant={busy ? 'disabled' : 'red'} size="lg" block className="join-go" onClick={start} disabled={busy}>
              {busy ? 'One moment...' : switchFrom ? 'Use this background' : 'Start decorating'}
              {!busy && <Icon name="chevron-right" size={24} strokeWidth={3} />}
            </ToyButton>
          </div>
        </div>
      </div>
      <Hill />

      {confirming && (
        <EraseDialog
          sceneName={oldBase?.name ?? 'current'}
          busy={busy}
          error={error}
          onCancel={() => {
            if (!busy) setConfirming(false);
          }}
          onConfirm={() => void apply()}
        />
      )}
    </main>
  );
}

/** Red "this erases your scene" dialog: the user must type DELETE. */
function EraseDialog({
  sceneName,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  sceneName: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [text, setText] = useState('');
  const ok = text.trim().toUpperCase() === 'DELETE';
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className="join-erase-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form
        className="join-erase"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="erase-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok && !busy) onConfirm();
        }}
      >
        <div className="join-erase__head">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3 2.5 20h19L12 3z" />
            <path d="M12 10v4.5M12 17.4v.1" />
          </svg>
          <h2 id="erase-title">Erase your scene?</h2>
        </div>
        <div className="join-erase__body">
          <p>
            Everything on your <strong>{sceneName}</strong> scene (stickers, lights, drawings, code) will be deleted.{' '}
            <strong>You can't bring it back.</strong>
          </p>
          <label htmlFor="erase-confirm" className="join-label">
            Type DELETE to confirm
          </label>
          <input
            id="erase-confirm"
            className="join-input join-erase__input"
            value={text}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="DELETE"
            autoFocus
            onChange={(e) => setText(e.target.value)}
          />
          <div className="join-msg join-msg--center" role="status" aria-live="polite">
            {error && <span className="join-msg__bad">{error}</span>}
          </div>
          <button type="submit" className="join-erase__go" disabled={!ok || busy}>
            {busy ? 'Erasing...' : 'Erase and change'}
          </button>
          <button type="button" className="join-outline join-erase__keep" onClick={onCancel} disabled={busy}>
            Keep my scene
          </button>
        </div>
      </form>
    </div>
  );
}
