// The three places and their medal colours (TECH-PLAN §14, VoteFlow.dc.html).
export interface Rank {
  /** 0-based slot: 0 = 1st. */
  slot: 0 | 1 | 2;
  label: '1st' | '2nd' | '3rd';
  points: 3 | 2 | 1;
  pts: string;
  color: string;
  shadow: string;
}

export const RANKS: readonly [Rank, Rank, Rank] = [
  { slot: 0, label: '1st', points: 3, pts: '3 pts', color: 'var(--gold)', shadow: '#c98f00' },
  { slot: 1, label: '2nd', points: 2, pts: '2 pts', color: 'var(--silver)', shadow: '#97a8ba' },
  { slot: 2, label: '3rd', points: 1, pts: '1 pt', color: 'var(--bronze)', shadow: '#b5682f' },
];

export const placeRank = (place: number): Rank | undefined => RANKS[place - 1];
