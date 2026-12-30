import { SuggestionKind } from 'harper.js';
import type { UnpackedLint, UnpackedLintGroups } from 'lint-framework';
import ProtocolClient from '../ProtocolClient';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const words = new Intl.Segmenter('en', { granularity: 'word' });
const problem = 'desert';

type State = { domain: string; enabled?: boolean; ignored?: Set<string> };
type Candidate = {
	edits: { offset: number; hash: string }[];
	readyAt?: number;
	expiresAt: number;
};

function findEdits(sentence: string) {
	let count = 0;
	const offsets: number[] = [];
	for (const { segment, index, isWordLike } of words.segment(sentence)) {
		if (isWordLike) count++;
		if (segment === problem) offsets.push(index);
	}
	if (count < 4 || !offsets.length) return;

	let hash = 2166136261;
	for (let i = 0; i < sentence.length; i++) {
		hash = Math.imul(hash ^ sentence.charCodeAt(i), 16777619);
	}
	return offsets.map((offset) => ({ offset, hash: `-${((hash ^ offset) >>> 0) + 1}` }));
}

export default class LocalModel {
	private state?: State;
	private candidates = new Map<string, Candidate>();
	private timer?: number;

	constructor(private readonly update: () => void) {
		chrome.storage.onChanged.addListener((changes, area) => {
			if (area !== 'local' || !this.state) return;
			if (
				changes.localModelEnabled ||
				changes.defaultEnable ||
				Object.keys(changes).some((key) => key.startsWith('domainStatus '))
			) {
				this.reset();
			} else if (changes.localModelIgnoredHashes) {
				this.state.ignored = new Set(changes.localModelIgnoredHashes.newValue);
			} else {
				return;
			}
			this.update();
		});
	}

	private reset() {
		window.clearTimeout(this.timer);
		this.state = undefined;
		this.candidates.clear();
	}

	private async loadState(domain: string) {
		const state: State = { domain };
		this.state = state;
		try {
			const { enabled, ignoredHashes } = await ProtocolClient.getLocalModelState(domain);
			if (this.state !== state) return;
			state.enabled = enabled;
			state.ignored ??= new Set(ignoredHashes);
		} catch (error) {
			if (this.state === state) this.reset();
			console.error('Failed to load local model settings:', error);
			return;
		}
		this.refresh();
	}

	private refresh = () => {
		window.clearTimeout(this.timer);
		const now = Date.now();
		let next = Number.POSITIVE_INFINITY;
		let changed = false;
		for (const [sentence, candidate] of this.candidates) {
			if (candidate.expiresAt <= now || this.state?.enabled === false) {
				this.candidates.delete(sentence);
				continue;
			}
			if (candidate.readyAt !== undefined && candidate.readyAt <= now && this.state?.enabled) {
				candidate.readyAt = undefined;
				changed = true;
			}
			next = Math.min(next, (this.state?.enabled && candidate.readyAt) || candidate.expiresAt);
		}
		if (next !== Number.POSITIVE_INFINITY) this.timer = window.setTimeout(this.refresh, next - now);
		if (changed) this.update();
	};

	peek(text: string, domain: string, harperLints: UnpackedLintGroups): UnpackedLint[] {
		if (this.state && this.state.domain !== domain) this.reset();
		if (this.state?.enabled === false || !text.includes(problem)) return [];

		const now = Date.now();
		const results: UnpackedLint[] = [];
		const groups = Object.values(harperLints);
		let added = false;
		for (const { segment, index } of sentences.segment(text)) {
			if (!segment.includes(problem)) continue;
			const sentence = segment.trim();
			let candidate = this.candidates.get(sentence);
			if (!candidate || candidate.expiresAt <= now) {
				const edits = findEdits(sentence);
				if (!edits) continue;
				if (!this.state) void this.loadState(domain);
				candidate = { edits, readyAt: now + 2000, expiresAt: now + 3000 };
				this.candidates.set(sentence, candidate);
				added = true;
				continue;
			}
			candidate.expiresAt = now + 3000;
			if (candidate.readyAt !== undefined) continue;

			const base = index + segment.indexOf(sentence);
			for (const { offset, hash } of candidate.edits) {
				if (this.state?.ignored?.has(hash)) continue;
				const start = base + offset;
				const end = start + problem.length;
				if (
					groups.some((lints) => lints.some(({ span }) => span.start < end && start < span.end))
				) {
					continue;
				}
				results.push({
					source: text,
					span: { start, end },
					problem_text: problem,
					message_html: 'Did you mean <code>dessert</code>?',
					lint_kind: 'WordChoice',
					lint_kind_pretty: 'Word Choice',
					suggestions: [{ kind: SuggestionKind.Replace, replacement_text: 'dessert' }],
					context_hash: hash,
				});
			}
		}
		if (added) this.refresh();
		return results;
	}
}
