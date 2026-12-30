import type { UnpackedLint, UnpackedLintGroups } from 'lint-framework';
import ProtocolClient from '../ProtocolClient';
import type { ModelSentence } from '../protocol';
import { isGoogleDocsPage } from './googleDocs';
import { projectEdits } from './modelEdits';

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
const words = new Intl.Segmenter('en', { granularity: 'word' });
const stableMs = 800;
const forgetMs = 3000;
const batchSize = 8;

type State = { domain: string; enabled?: boolean; ignored?: Set<string> };
type Entry = {
	firstSeen: number;
	lastSeen: number;
	lints?: UnpackedLint[];
};

function hasFourWords(sentence: string): boolean {
	let count = 0;
	for (const { isWordLike } of words.segment(sentence)) {
		if (isWordLike && ++count >= 4) return true;
	}
	return false;
}

export default class LocalModel {
	private state?: State;
	private entries = new Map<string, Entry>();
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
		for (const [key, entry] of this.entries) {
			const remaining = entry.lastSeen + forgetMs - now;
			if (remaining <= 0) this.entries.delete(key);
			else next = Math.min(next, remaining);
		}
		this.timer =
			next === Number.POSITIVE_INFINITY ? undefined : window.setTimeout(this.expire, next);
	};

	private async submit(state: State, batch: Map<Entry, ModelSentence>) {
		this.sending = true;
		const results = await ProtocolClient.llmLint(state.domain, Array.from(batch.values()));
		if (this.state !== state) return;
		this.sending = false;
		if (!results.length) {
			this.retryAt = Date.now() + this.backoff;
			this.backoff = Math.min(this.backoff * 2, 30_000);
			return;
		}
		this.backoff = 2000;
		let i = 0;
		for (const [entry, sentence] of batch) {
			const { edits } = results[i++];
			if (Date.now() - entry.lastSeen < forgetMs) entry.lints = projectEdits(sentence.text, edits);
		}
		this.update();
	}

	peek(text: string, domain: string, harperLints: UnpackedLintGroups): UnpackedLint[] {
		if (this.state && this.state.domain !== domain) this.reset();
		if (this.state?.enabled === false) return [];

		const now = Date.now();
		const results: UnpackedLint[] = [];
		let batch: Map<Entry, ModelSentence> | undefined;
		let groups: UnpackedLint[][] | undefined;
		const occurrences = isGoogleDocsPage() ? new Map<string, number>() : undefined;
		let previous = '';
		for (const { segment, index } of sentences.segment(text)) {
			const sentence = segment.trim();
			if (!sentence) continue;
			const before = previous.slice(-1000);
			previous = sentence;
			if (sentence.length > 1600) continue;
			let key: string;
			if (occurrences) {
				const ordinal = occurrences.get(sentence) ?? 0;
				occurrences.set(sentence, ordinal + 1);
				key = `${ordinal}:${sentence}`;
			} else {
				key = `${before.length}:${before}${sentence}`;
			}
			const entry = this.entries.get(key);
			if (!entry || now - entry.lastSeen >= forgetMs) {
				if (!hasFourWords(sentence)) continue;
				if (!this.state) void this.loadState(domain);
				this.entries.set(key, { firstSeen: now, lastSeen: now });
				if (this.timer === undefined) this.timer = window.setTimeout(this.expire, forgetMs);
				continue;
			}
			entry.lastSeen = now;
			if (!entry.lints) {
				if (
					!this.state?.enabled ||
					this.sending ||
					now < this.retryAt ||
					now - entry.firstSeen < stableMs
				)
					continue;
				batch ??= new Map();
				if (batch.size < batchSize && !batch.has(entry)) {
					batch.set(entry, { id: String(batch.size), text: sentence, before });
				}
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
