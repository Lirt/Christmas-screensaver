// Voting on the phone (docs/spec/product.md, prototype VoteFlow.dc.html). Mounted by PhoneApp on top of the editor.
// open: "Voting is open" sheet -> rank (tap 1st/2nd/3rd) -> check & send (podium) -> "Ballot sent" (change until close).
// revealed: "Results are on the big screen!". closed: renders nothing.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ballot, VoteCandidate, VoteState } from '@shared';
import type { PhoneSession } from '../session';
import { Icon, Sheet, ToyButton } from '../ui';
import { Stage } from '../stage';
import { RANKS, type Rank } from './ranks';
import { usePhoneVote, type PhoneVote } from './usePhoneVote';
import './vote.css';

type Step = 'sheet' | 'peek' | 'rank' | 'check' | 'sent';
type Picks = (string | null)[];
const EMPTY: Picks = [null, null, null];

const picksOf = (b: Ballot | null | undefined): Picks => (b ? [b.first, b.second ?? null, b.third ?? null] : EMPTY);

function toBallot(picks: Picks): Ballot | null {
  const ids = picks.filter((x): x is string => !!x);
  if (!ids.length) return null;
  const [first, second, third] = ids;
  return { first, ...(second ? { second } : {}), ...(third ? { third } : {}) };
}

export function PhoneVoteLayer({ session }: { session: PhoneSession }) {
  const [step, setStep] = useState<Step>('sheet');
  const [picks, setPicks] = useState<Picks>(EMPTY);
  const [seenReveal, setSeenReveal] = useState(false);
  const vote = usePhoneVote(session, step === 'rank' || step === 'check' || step === 'sent');
  const { info } = vote;
  const state: VoteState = info?.state ?? 'closed';

  // A new voting round (or the first poll) decides where we start. Team members share one ballot per scene.
  const prev = useRef<VoteState | null>(null);
  useEffect(() => {
    if (!info || prev.current === info.state) return;
    prev.current = info.state;
    setStep(info.state === 'open' && info.ownBallot ? 'sent' : 'sheet');
    setSeenReveal(false);
    setPicks(picksOf(info.ownBallot));
  }, [info]);

  if (state === 'closed' || !info) return null;

  if (state === 'revealed') {
    return (
      <>
        <Sheet open={!seenReveal} onClose={() => setSeenReveal(true)} title="">
          <div className="pv-sheet">
            <div className="pv-sheet__icon"><Icon name="star" size={34} strokeWidth={2.2} /></div>
            <div className="pv-sheet__title">Results are on the big screen!</div>
            <p className="pv-sheet__text">Voting is closed. Look up and see who won.</p>
            <ToyButton variant="red" size="lg" block onClick={() => setSeenReveal(true)}>Got it</ToyButton>
          </div>
        </Sheet>
        {seenReveal && (
          <div className="pv-float">
            <span className="pv-float__label">Results are on the big screen</span>
          </div>
        )}
      </>
    );
  }

  // state === 'open'
  const choiceIds = new Set(vote.choices.map((c) => c.sceneId));
  const valid = picks.map((p) => (p && choiceIds.has(p) ? p : null));
  const startRank = () => {
    setPicks(picksOf(info.ownBallot));
    setStep('rank');
  };

  return (
    <>
      {step === 'sheet' && (
        <Sheet open onClose={() => setStep('peek')} title="">
          <div className="pv-sheet">
            <div className="pv-sheet__icon"><Icon name="star" size={34} strokeWidth={2.2} /></div>
            <div className="pv-sheet__title">Voting is open!</div>
            <p className="pv-sheet__text">
              Pick your 3 favourite scenes.
              <br />
              Editing is paused until voting closes.
            </p>
            <div className="pv-medals">
              {RANKS.map((r) => (
                <span key={r.label} className="pv-medal" style={{ background: r.color, boxShadow: `0 3px 0 ${r.shadow}` }}>
                  {r.label} · {r.pts}
                </span>
              ))}
            </div>
            <ToyButton variant="red" size="lg" block onClick={info.ownBallot ? () => setStep('sent') : startRank}>
              {info.ownBallot ? 'See my ballot' : 'Vote now'}
              <Icon name="back" size={22} strokeWidth={3} style={{ transform: 'scaleX(-1)' }} />
            </ToyButton>
            <button type="button" className="pv-link" onClick={() => setStep('peek')}>
              Later, let me look at my scene
            </button>
            <p className="pv-sheet__note">One ballot per scene. Anyone on your team can fill it in.</p>
          </div>
        </Sheet>
      )}

      {step === 'peek' && (
        <div className="pv-float">
          <span className="pv-dot" />
          <span className="pv-float__label">Voting open · editing paused</span>
          <ToyButton variant="red" size="sm" onClick={() => setStep(info.ownBallot ? 'sent' : 'sheet')}>
            Vote
          </ToyButton>
        </div>
      )}

      {step === 'rank' && (
        <RankScreen
          vote={vote}
          picks={valid}
          setPicks={setPicks}
          onBack={() => setStep(info.ownBallot ? 'sent' : 'sheet')}
          onNext={() => setStep('check')}
        />
      )}

      {step === 'check' && (
        <CheckScreen
          vote={vote}
          session={session}
          picks={valid}
          onBack={() => setStep('rank')}
          onSent={() => setStep('sent')}
        />
      )}

      {step === 'sent' && (
        <SentScreen vote={vote} session={session} onChange={startRank} onPeek={() => setStep('peek')} />
      )}
    </>
  );
}

// ---------- pieces ----------

function Thumb({ vote, c }: { vote: PhoneVote; c: VoteCandidate }) {
  return (
    <div className="pv-thumb">
      <Stage baseId={c.baseId} items={vote.itemsOf(c.sceneId)} mode="grid" />
    </div>
  );
}

function Num({ rank, size = 30 }: { rank: Rank; size?: number }) {
  return (
    <span
      className="pv-num"
      style={{ width: size, height: size, background: rank.color, boxShadow: `0 3px 0 ${rank.shadow}` }}
    >
      {rank.slot + 1}
    </span>
  );
}

function TopBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="pv-top">
      <button type="button" className="pv-back" aria-label="Back" onClick={onBack}>
        <Icon name="back" size={20} strokeWidth={3} />
      </button>
      <div className="pv-top__title">{title}</div>
    </div>
  );
}

function RankScreen({
  vote,
  picks,
  setPicks,
  onBack,
  onNext,
}: {
  vote: PhoneVote;
  picks: Picks;
  setPicks: (p: Picks) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [full, setFull] = useState(false);
  const tm = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(tm.current), []);
  const byId = useMemo(() => new Map(vote.choices.map((c) => [c.sceneId, c])), [vote.choices]);

  const tap = (id: string) => {
    const at = picks.indexOf(id);
    const next = picks.slice();
    if (at >= 0) next[at] = null;
    else {
      const free = next.indexOf(null);
      if (free < 0) {
        setFull(true);
        clearTimeout(tm.current);
        tm.current = setTimeout(() => setFull(false), 2600);
        return;
      }
      next[free] = id;
    }
    setFull(false);
    setPicks(next);
  };
  const has1 = picks.some(Boolean);

  return (
    <div className="pv-screen bg-phone">
      <TopBar title="Pick your favourites" onBack={onBack} />
      <p className="pv-hint">Tap a scene to give it the next place. Tap it again to remove it.</p>
      <div className="pv-picks">
        {RANKS.map((r) => {
          const c = picks[r.slot] ? byId.get(picks[r.slot]!) : undefined;
          return (
            <div key={r.label} className="pv-pick">
              <Num rank={r} />
              <div className="pv-pick__text">
                <div className="pv-pick__name" style={{ color: c ? undefined : r.slot === 0 ? 'var(--error)' : '#5b6f8a' }}>
                  {c ? c.nickname : r.slot === 0 ? 'Required' : 'Optional'}
                </div>
                <div className="pv-pick__pts">{r.pts}</div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="pv-scroll">
        <div className="pv-grid">
          {vote.choices.map((c) => {
            const at = picks.indexOf(c.sceneId);
            const r = at >= 0 ? RANKS[at] : null;
            return (
              <button
                key={c.sceneId}
                type="button"
                className="pv-card"
                aria-label={r ? `${c.nickname}, ${r.label} place. Tap to remove.` : `${c.nickname}. Tap to give it the next place.`}
                style={{ borderColor: r ? r.color : '#fff', boxShadow: `0 4px 0 ${r ? r.shadow : 'var(--card-shadow-color)'}` }}
                onClick={() => tap(c.sceneId)}
              >
                <Thumb vote={vote} c={c} />
                <div className="pv-card__name">{c.nickname}</div>
                {r && (
                  <span className="pv-badge" style={{ background: r.color, boxShadow: `0 3px 0 ${r.shadow}` }}>
                    {r.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {vote.choices.length === 0 && <p className="pv-note">No other scenes to vote for yet.</p>}
        <p className="pv-note">Your own scene isn't here. No voting for yourself!</p>
      </div>
      {full && (
        <div role="status" className="pv-toast">
          All 3 places are taken. Tap a pick to remove it.
        </div>
      )}
      <div className="pv-foot">
        <ToyButton variant={has1 ? 'red' : 'disabled'} size="lg" block disabled={!has1} onClick={onNext}>
          {has1 ? 'Check & send' : 'Pick your 1st place'}
        </ToyButton>
      </div>
    </div>
  );
}

function CheckScreen({
  vote,
  session,
  picks,
  onBack,
  onSent,
}: {
  vote: PhoneVote;
  session: PhoneSession;
  picks: Picks;
  onBack: () => void;
  onSent: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(vote.choices.map((c) => [c.sceneId, c]));
  const ballot = toBallot(picks);

  const send = async () => {
    if (!ballot || busy) return;
    setBusy(true);
    setError(null);
    const err = await vote.send(ballot);
    setBusy(false);
    if (err) setError(err);
    else onSent();
  };

  return (
    <div className="pv-screen bg-phone">
      <TopBar title="" onBack={onBack} />
      <div className="pv-scroll pv-scroll--center">
        <h2 className="pv-h">Your ballot</h2>
        <p className="pv-sub">From scene {session.nickname} · one ballot per scene</p>
        <div className="pv-pod">
          {[1, 0, 2].map((slot) => {
            const r = RANKS[slot];
            const c = picks[slot] ? byId.get(picks[slot]!) : undefined;
            return (
              <div key={slot} className="pv-pod__col">
                {c ? (
                  <div className="pv-pod__card" style={{ borderColor: r.color, boxShadow: `0 4px 0 ${r.shadow}` }}>
                    <Thumb vote={vote} c={c} />
                    <div className="pv-pod__name">{c.nickname}</div>
                  </div>
                ) : (
                  <div className="pv-pod__empty" style={{ color: slot === 0 ? 'var(--error)' : '#5b6f8a' }}>
                    {slot === 0 ? 'Required' : 'Optional'}
                  </div>
                )}
                <div className={`pv-step pv-step--${slot + 1}`} style={{ background: r.color, boxShadow: `inset -8px 0 0 ${r.shadow}` }}>
                  <div className="pv-step__n">{slot + 1}</div>
                  <div className="pv-step__pts">{r.pts}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="pv-foot pv-foot--col">
        {error && <div role="alert" className="pv-error">{error}</div>}
        <ToyButton variant={ballot ? 'red' : 'disabled'} size="lg" block disabled={!ballot || busy} onClick={send}>
          {busy ? 'Sending...' : 'Send ballot'}
        </ToyButton>
        <ToyButton variant="white" block onClick={onBack} style={{ border: '3px solid var(--navy)' }}>
          Change picks
        </ToyButton>
        <p className="pv-note">You can change it until the host closes voting.</p>
      </div>
    </div>
  );
}

function SentScreen({
  vote,
  session,
  onChange,
  onPeek,
}: {
  vote: PhoneVote;
  session: PhoneSession;
  onChange: () => void;
  onPeek: () => void;
}) {
  const info = vote.info!;
  const byId = new Map(info.candidates.map((c) => [c.sceneId, c]));
  const ballot = info.ownBallot;
  const rows = ballot
    ? RANKS.map((r) => ({ r, c: byId.get([ballot.first, ballot.second, ballot.third][r.slot] ?? '') })).filter((x) => x.c)
    : [];
  const total = info.sceneCount >= info.ballotCount ? ` of ${info.sceneCount}` : '';

  return (
    <div className="pv-screen bg-phone">
      <div className="pv-live">
        <span className="pv-dot" />
        Voting open · {info.ballotCount}
        {total} ballot{info.ballotCount === 1 && !total ? '' : 's'} in
      </div>
      <div className="pv-scroll pv-scroll--center">
        <div className="pv-check"><Icon name="check" size={48} strokeWidth={3.4} /></div>
        <h2 className="pv-h pv-h--big">Ballot sent!</h2>
        <p className="pv-sub">Thanks, {session.nickname}! Your team can still change it until voting closes.</p>
        <div className="pv-summary">
          {rows.map(({ r, c }) => (
            <div key={r.label} className="pv-summary__row">
              <Num rank={r} />
              <div className="pv-summary__thumb"><Thumb vote={vote} c={c!} /></div>
              <div className="pv-summary__name">{c!.nickname}</div>
              <div className="pv-summary__pts">{r.pts}</div>
            </div>
          ))}
          {rows.length === 0 && <div className="pv-note">Your picks are no longer on the ballot. Change your ballot to pick again.</div>}
        </div>
        <div className="pv-wait">
          <Icon name="eye" size={34} strokeWidth={2} style={{ color: 'var(--yellow)' }} />
          <div>
            <div className="pv-wait__title">Eyes on the big screen</div>
            <div className="pv-wait__text">Results appear when the host closes voting.</div>
          </div>
        </div>
        <ToyButton variant="white" block onClick={onChange} style={{ border: '3px solid var(--navy)' }}>
          Change ballot
        </ToyButton>
        <button type="button" className="pv-link" onClick={onPeek}>Look at my scene</button>
      </div>
    </div>
  );
}
