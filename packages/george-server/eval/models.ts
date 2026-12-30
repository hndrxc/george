const baselines: readonly string[] = ['qwen3.5:2b', 'qwen3.5:4b'];
const alternatives: readonly string[] = [
	'qwen3:4b-instruct',
	'ministral-3:3b',
	'granite4.1:3b',
	'phi4-mini:3.8b',
	'gemma4:e2b-it-qat',
	'qwen3.5:4b-q8_0',
	'gemma4:e4b-it-qat',
];
const all = [...baselines, ...alternatives];

export function modelsFor(selection?: string): readonly string[] {
	if (selection === undefined || selection === 'baselines') return baselines;
	if (selection === 'alternatives') return alternatives;
	if (selection === 'all') return all;
	if (all.includes(selection)) return [selection];
	throw new Error('Usage: --models baselines|alternatives|all|<model-tag>');
}
