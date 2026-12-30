import type { UnpackedLint, UnpackedLintGroups } from 'lint-framework';
import ProtocolClient from '../ProtocolClient';
import type { ModelSentence } from '../protocol';
import { projectEdits } from './modelEdits';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const words = new Intl.Segmenter('en', { granularity: 'word' });
const stableMs = 800;
const forgetMs = 3000;
const batchSize = 8;

type State = { domain: string; enabled?: boolean; ignored?: Set<string> };
type Entry = {
	before: string;
	firstSeen: number;
	lastSeen: number;
	lints?: UnpackedLint[];
};
type Batch = { sentence: ModelSentence; entries: Entry[] };

function hasFourWords(sentence: string): boolean {
	let count = 0;
	for (const { isWordLike } of words.segment(sentence)) {
		if (isWordLike && ++count >= 4) return true;
	}
	return false;
}

export default class LocalModel {
	private state?: State;
	private entries = new Map<string, Entry[]>();
	private timer?: number;
	private sending = false;
	private retryAt = 0;
	private backoff = 2000;

	constructor(private readonly update: () => void) {
		chrome.storage.onChanged.addListener((changes, area) => {
			if (area !== 'local' || !this.state) return;
			if (
				changes.localModelEnabled ||
				changes.localModelName ||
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
		this.timer = undefined;
		this.state = undefined;
		this.entries.clear();
		this.sending = false;
		this.retryAt = 0;
		this.backoff = 2000;
	}

	private async loadState(domain: string) {
		const state: State = { domain };
		this.state = state;
		try {
			const { enabled, ignoredHashes } = await ProtocolClient.getLocalModelState(domain);
			if (this.state !== state) return;
			state.enabled = enabled;
			state.ignored ??= new Set(ignoredHashes);
			if (!enabled) this.entries.clear();
		} catch {
			if (this.state === state) this.reset();
		}
	}

	private expire = () => {
		const now = Date.now();
		let next = Number.POSITIVE_INFINITY;
		for (const [sentence, entries] of this.entries) {
			for (let i = entries.length - 1; i >= 0; i--) {
				const remaining = entries[i].lastSeen + forgetMs - now;
				if (remaining <= 0) entries.splice(i, 1);
				else next = Math.min(next, remaining);
			}
			if (entries.length === 0) this.entries.delete(sentence);
		}
		this.timer =
			next === Number.POSITIVE_INFINITY ? undefined : window.setTimeout(this.expire, next);
	};

	private async submit(state: State, batch: Batch[]) {
		this.sending = true;
		const results = await ProtocolClient.llmLint(
			state.domain,
			batch.map(({ sentence }) => sentence),
		);
		if (this.state !== state) return;
		this.sending = false;
		if (!results.length) {
			this.retryAt = Date.now() + this.backoff;
			this.backoff = Math.min(this.backoff * 2, 30_000);
			return;
		}
		this.backoff = 2000;
		let i = 0;
		for (const { sentence, entries } of batch) {
			const { edits } = results[i++];
			const lints = projectEdits(sentence.text, edits);
			for (const entry of entries) {
				if (Date.now() - entry.lastSeen < forgetMs) entry.lints = lints;
			}
		}
		this.update();
	}

	peek(text: string, domain: string, harperLints: UnpackedLintGroups): UnpackedLint[] {
		if (this.state && this.state.domain !== domain) this.reset();
		if (this.state?.enabled === false) return [];

		const now = Date.now();
		const results: UnpackedLint[] = [];
		let batch: Batch[] | undefined;
		let groups: UnpackedLint[][] | undefined;
		const occurrences = new Map<string, number>();
		let previous = '';
		for (const { segment, index } of sentences.segment(text)) {
			const sentence = segment.trim();
			if (!sentence) continue;
			const before = previous.slice(-1000);
			previous = sentence;
			if (sentence.length > 1600) continue;
			const ordinal = occurrences.get(sentence) ?? 0;
			occurrences.set(sentence, ordinal + 1);
			let matches = this.entries.get(sentence);
			if (!matches) {
				if (!hasFourWords(sentence)) continue;
				if (!this.state) void this.loadState(domain);
				matches = [];
				this.entries.set(sentence, matches);
			}
			if (matches.length > ordinal + 1 && matches[ordinal].before !== before) {
				const other = matches.findIndex(
					(candidate, i) => i > ordinal && candidate.before === before,
				);
				if (other !== -1) [matches[ordinal], matches[other]] = [matches[other], matches[ordinal]];
			}
			const entry = matches[ordinal];
			if (!entry || now - entry.lastSeen >= forgetMs) {
				matches[ordinal] = { firstSeen: now, lastSeen: now, before };
				if (this.timer === undefined) this.timer = window.setTimeout(this.expire, forgetMs);
				continue;
			}
			entry.before = before;
			entry.lastSeen = now;
			if (!entry.lints) {
				if (
					!this.state?.enabled ||
					this.sending ||
					now < this.retryAt ||
					now - entry.firstSeen < stableMs
				)
					continue;
				batch ??= [];
				let item = batch.find(
					({ sentence: input }) => input.text === sentence && input.before === before,
				);
				if (!item) {
					if (batch.length >= batchSize) continue;
					item = {
						sentence: { id: String(batch.length), text: sentence, before },
						entries: [],
					};
					batch.push(item);
				}
				item.entries.push(entry);
				continue;
			}
			if (!entry.lints.length) continue;
			const base = index + segment.indexOf(sentence);
			for (const lint of entry.lints) {
				if (this.state?.ignored?.has(lint.context_hash)) continue;
				const start = base + lint.span.start;
				const end = base + lint.span.end;
				groups ??= Object.values(harperLints);
				if (groups.some((lints) => lints.some(({ span }) => span.start < end && start < span.end)))
					continue;
				results.push({ ...lint, source: text, span: { start, end } });
			}
		}
		if (batch && this.state) void this.submit(this.state, batch);
		return results;
	}
}
