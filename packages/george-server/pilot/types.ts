import type { RewriteTone } from '../src/rewrite.ts';

export const quotas = {
	clean: 165,
	grammar: 110,
	wrongWord: 55,
	protected: 60,
	formal: 28,
	friendlier: 28,
	shorter: 27,
	clearer: 27,
} satisfies Record<'clean' | 'grammar' | 'wrongWord' | 'protected' | RewriteTone, number>;

export type Task = keyof typeof quotas;
export type Pair = { input: string; output: string };
export type Candidate = Pair & { task: Task };
export type Row = Candidate & { id: string };
