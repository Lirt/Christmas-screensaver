// Drafts of the AI & code tab. They live outside the components so switching editor tabs keeps what you typed.
import { create } from 'zustand';
import type { TixyShape } from '@shared';
import { CODE_STARTER, TIXY_EXAMPLES } from './examples';

export type AiSub = 'connect' | 'paste' | 'code' | 'tixy';
export type AgentId = 'claude-code' | 'codex' | 'gemini' | 'cursor' | 'vscode' | 'claude-app' | 'other';
export type PromptKind = 'svg' | 'code' | 'tixy';

export interface CodeDraft {
  name: string;
  /** What is in the textarea. */
  src: string;
  /** What the preview runs (set by Run). */
  running: string;
  /** The scene item this draft was loaded from, or null for a new one. */
  loadedId: string | null;
}

export interface TixyDraft {
  name: string;
  expr: string;
  cols: number;
  rows: number;
  shape: TixyShape;
  colors: [string, string];
  loadedId: string | null;
  /** Id of the example chip last used (for highlighting). */
  example: string | null;
}

export interface AiState {
  sub: AiSub;
  agent: AgentId;
  promptKind: PromptKind;
  /** Id of the item the tab added last: selecting it must not switch the sub-tab. */
  lastAddedId: string | null;
  pasteText: string;
  pasteName: string;
  code: CodeDraft;
  tixy: TixyDraft;
  set: (p: Partial<Pick<AiState, 'sub' | 'agent' | 'promptKind' | 'pasteText' | 'pasteName' | 'lastAddedId'>>) => void;
  setCode: (p: Partial<CodeDraft>) => void;
  setTixy: (p: Partial<TixyDraft>) => void;
}

const first = TIXY_EXAMPLES[0];

export const useAi = create<AiState>()((set) => ({
  sub: 'connect',
  agent: 'claude-code',
  promptKind: 'svg',
  lastAddedId: null,
  pasteText: '',
  pasteName: '',
  code: { name: 'My code', src: CODE_STARTER, running: CODE_STARTER, loadedId: null },
  tixy: {
    name: 'My tixy',
    expr: first.expr,
    cols: first.cols,
    rows: first.rows,
    shape: first.shape,
    colors: first.colors,
    loadedId: null,
    example: first.id,
  },
  set: (p) => set(p),
  setCode: (p) => set((s) => ({ code: { ...s.code, ...p } })),
  setTixy: (p) => set((s) => ({ tixy: { ...s.tixy, ...p } })),
}));
