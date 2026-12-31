import type { RewriteTone } from '../src/rewrite.ts';

export const mix = {
	clean: 18000,
	grammar: 9000,
	wrongWord: 5000,
	protected: 4000,
	formal: 2250,
	friendlier: 2250,
	shorter: 2250,
	clearer: 2250,
} satisfies Record<'clean' | 'grammar' | 'wrongWord' | 'protected' | RewriteTone, number>;

export type Task = keyof typeof mix;

export const quotas: Record<Task, number> = {
	clean: 165,
	grammar: 110,
	wrongWord: 55,
	protected: 60,
	formal: 28,
	friendlier: 28,
	shorter: 27,
	clearer: 27,
};
export type Style = 'email' | 'chat' | 'fragment' | 'technical' | 'dialect' | 'facts';
export type Batch = { task: Task; count: number; style: Style; seed: number };
export type Pair = { input: string; output: string };
export type Candidate = Pair & { task: Task };
export type Row = Candidate & { id: string };
