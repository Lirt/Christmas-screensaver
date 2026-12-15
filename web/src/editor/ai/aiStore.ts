// Drafts of the Gizmos tab. They live outside the components so switching editor tabs keeps what you typed.
// Gizmos only adds new things; items already in the scene are edited live in the Edit tab (Tixy / Code sub-tab).
import { create } from 'zustand';
import type { TixyShape } from '@shared';
import { CODE_EXAMPLES, TIXY_EXAMPLES } from './examples';

export type AiSub = 'tixy' | 'code' | 'paste';
export type AgentId = 'claude-code' | 'codex' | 'gemini' | 'cursor' | 'vscode' | 'claude-app' | 'other';
export type PromptKind = 'svg' | 'code' | 'tixy';

/** The Code sub-tab never binds to a scene item: it only adds new ones. The draft survives switching tabs. */
export interface CodeDraft {
  /** What is in the textarea. */
  src: string;
  /** Id of the example the code comes from, or null once edited ("Custom code"). */
  example: string | null;
  /** Item box for "Add to scene" and the preview (the picked example's size). */
  box: { w: number; h: number };
}

export interface TixyDraft {
  name: string;
  expr: string;
  cols: number;
  rows: number;
  shape: TixyShape;
  colors: [string, string];
  /** Id of the example chip last used (for highlighting). */
  example: string | null;
}

export interface AiState {
  sub: AiSub;
  agent: AgentId;
  promptKind: PromptKind;
  pasteText: string;
  pasteName: string;
  code: CodeDraft;
  tixy: TixyDraft;
  set: (p: Partial<Pick<AiState, 'sub' | 'agent' | 'promptKind' | 'pasteText' | 'pasteName'>>) => void;
  setCode: (p: Partial<CodeDraft>) => void;
  setTixy: (p: Partial<TixyDraft>) => void;
}

const first = TIXY_EXAMPLES[0];
const firstCode = CODE_EXAMPLES[0];

export const useAi = create<AiState>()((set) => ({
  sub: 'tixy',
  agent: 'claude-code',
  promptKind: 'svg',
  pasteText: '',
  pasteName: '',
  code: { src: firstCode.code, example: firstCode.id, box: { w: firstCode.w, h: firstCode.h } },
  tixy: {
    name: first.name,
    expr: first.expr,
    cols: first.cols,
    rows: first.rows,
    shape: first.shape,
    colors: first.colors,
    example: first.id,
  },
  set: (p) => set(p),
  setCode: (p) => set((s) => ({ code: { ...s.code, ...p } })),
  setTixy: (p) => set((s) => ({ tixy: { ...s.tixy, ...p } })),
}));
