import type { LintFramework } from 'lint-framework';
import ProtocolClient from '../ProtocolClient';
import type { RewriteTone } from '../protocol';
import { isGoogleDocsPage } from './googleDocs';
import { readSelection, type WritingSelection } from './selection';
import styles from './writingTools.css?inline';

const tones = {
	formal: 'More formal',
	friendlier: 'Friendlier',
	shorter: 'Shorter',
	clearer: 'Clearer',
} satisfies Record<RewriteTone, string>;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
	const node = document.createElement(tag);
	node.textContent = text;
	return node;
}

function button(label: string, action: () => void) {
	const node = element('button', label);
	node.type = 'button';
	node.onclick = action;
	return node;
}

function createPanel(selection: WritingSelection, dismiss: () => void) {
	const host = element('div');
	host.style.cssText =
		'all:initial;position:fixed;inset:0 auto auto 0;width:0;height:0;z-index:2147483647';
	const root = host.attachShadow({ mode: 'closed' });
	const sheet = new CSSStyleSheet();
	sheet.replaceSync(styles);
	root.adoptedStyleSheets = [sheet];
	const panel = element('section');
	panel.setAttribute('aria-label', 'George writing tools');
	root.append(panel);
	const selected = selection.text;
	const trigger = button('G', open);
	trigger.className = 'trigger';
	trigger.title = 'Rewrite with George';
	trigger.setAttribute('aria-label', trigger.title);
	panel.append(trigger);
	const choices = element('nav');
	const review = element('div');
	const status = element('div');
	status.className = 'status';
	status.setAttribute('role', 'status');
	let request = 0;

	function position() {
		const { left, right, top, bottom } = selection.rect;
		const { width, height } = panel.getBoundingClientRect();
		const x = trigger.isConnected ? right - 8 : (left + right - width) / 2;
		const y = bottom + 8 + height <= innerHeight - 8 ? bottom + 8 : top - height - 8;
		panel.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`;
		panel.style.top = `${Math.max(8, Math.min(y, innerHeight - height - 8))}px`;
	}

	function open() {
		const header = element('header');
		const close = button('×', dismiss);
		close.setAttribute('aria-label', 'Close George');
		header.append(element('strong', 'George'), element('small', 'Local rewrite'), close);
		panel.className = 'card';
		panel.replaceChildren(header, choices, review, status);
		if (selected.length > 1600) {
			status.textContent = 'Select up to 1,600 characters to rewrite.';
		} else {
			for (const tone of Object.keys(tones) as RewriteTone[]) {
				const choice = button(tones[tone], () => {
					for (const item of choices.children)
						item.setAttribute('aria-pressed', String(item === choice));
					void rewrite(tone, 0);
				});
				choices.append(choice);
			}
		}
		position();
	}

	async function rewrite(tone: RewriteTone, attempt: number) {
		if (!selection.isCurrent()) return dismiss();
		const id = ++request;
		const columns = element('div');
		columns.className = 'columns';
		const original = element('article');
		original.append(element('small', 'Original'), element('p', selected));
		const preview = element('article');
		const result = element('p', 'Rewriting locally…');
		preview.append(element('small', 'Rewrite'), result);
		columns.append(original, preview);
		status.textContent = '';
		review.replaceChildren(columns);
		position();
		const response = await ProtocolClient.rewrite(location.hostname, selected, tone, attempt);
		if (request !== id || !host.isConnected) return;
		if (!selection.isCurrent() || response.error === 'disabled') return dismiss();
		const text = response.rewrite;
		const actions = element('footer');
		if (text) {
			result.textContent = text;
			const replace = button('Replace', async () => {
				replace.disabled = true;
				if (selection.isCurrent() && (await selection.replace(text))) dismiss();
				else status.textContent = 'Could not replace this selection. Copy the rewrite instead.';
			});
			replace.className = 'primary';
			const copy = button('Copy', async () => {
				try {
					await navigator.clipboard.writeText(text);
					copy.textContent = 'Copied';
				} catch {
					status.textContent = 'Allow clipboard access to copy the rewrite.';
				}
			});
			actions.append(replace, copy);
		} else {
			result.textContent =
				response.error === 'offline'
					? 'George couldn’t reach the local model. Check the server and Ollama.'
					: 'No safe alternative this time. Try a different style or a shorter selection.';
		}
		if (attempt < 100) actions.append(button('Try again', () => void rewrite(tone, attempt + 1)));
		review.append(actions);
		position();
	}

	root.addEventListener('mousedown', (event) => event.preventDefault());
	root.addEventListener('click', (event) => event.stopPropagation());
	document.documentElement.append(host);
	position();
	return host;
}

export function installWritingTools(fw: LintFramework) {
	let host: HTMLElement | undefined;
	let generation = 0;
	let frame = 0;
	function dismiss() {
		generation++;
		cancelAnimationFrame(frame);
		host?.remove();
		host = undefined;
	}
	async function show() {
		const selection = readSelection(fw);
		if (!selection) return;
		const id = generation;
		const state = await ProtocolClient.getLocalModelState(location.hostname).catch(() => null);
		if (state?.enabled && id === generation && selection.isCurrent()) {
			host = createPanel(selection, dismiss);
		}
	}
	function schedule() {
		if (host && document.activeElement === host) return;
		dismiss();
		frame = requestAnimationFrame(() => void show());
	}
	document.addEventListener(
		'pointerdown',
		(event) => {
			if (event.target !== host) dismiss();
		},
		true,
	);
	document.addEventListener(
		'keydown',
		(event) => {
			if (event.key === 'Escape') dismiss();
		},
		true,
	);
	document.addEventListener('input', dismiss, true);
	window.addEventListener('resize', dismiss);
	window.addEventListener(
		'scroll',
		(event) => {
			if (event.target !== host) dismiss();
		},
		true,
	);
	chrome.storage.onChanged.addListener((changes, area) => {
		if (
			area === 'local' &&
			Object.keys(changes).some(
				(key) =>
					key.startsWith('domainStatus ') ||
					key === 'defaultEnable' ||
					key === 'localModelEnabled' ||
					key === 'localModelName',
			)
		)
			dismiss();
	});
	if (isGoogleDocsPage()) {
		const watch = () => {
			const bridge = document.getElementById('harper-google-docs-main-world-bridge');
			if (!bridge) return;
			init.disconnect();
			const observer = new MutationObserver((changes) => {
				if (
					changes.some(
						(change) =>
							change.type === 'childList' ||
							(change.attributeName &&
								bridge.getAttribute(change.attributeName) !== change.oldValue),
					)
				)
					schedule();
			});
			observer.observe(bridge, {
				childList: true,
				attributeOldValue: true,
				attributeFilter: ['data-harper-selection-start', 'data-harper-selection-end'],
			});
			schedule();
		};
		const init = new MutationObserver(watch);
		init.observe(document.documentElement, { childList: true });
		watch();
	} else {
		document.addEventListener('selectionchange', schedule);
		schedule();
	}
}
