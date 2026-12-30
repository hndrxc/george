import type { Span } from 'harper.js';
import {
	applySuggestion,
	getRangeForTextSpan,
	type IgnorableLintBox,
	isFormEl,
	type LintFramework,
} from 'lint-framework';

import { isGoogleDocsPage } from './googleDocs';

function caretTarget(fw: LintFramework) {
	if (isGoogleDocsPage()) {
		const bridge = document.getElementById('harper-google-docs-main-world-bridge');
		const mirror = document.getElementById('harper-google-docs-target');
		const target = mirror?.closest<HTMLElement>('.kix-appview-editor');
		if (!bridge || !mirror || !target || !fw.hasTarget(mirror)) return;
		const { harperSelectionStart, harperSelectionEnd } = bridge.dataset;
		if (harperSelectionStart !== harperSelectionEnd) return;
		const caret = Number(harperSelectionStart);
		const text = bridge.textContent;
		if (!text || !Number.isInteger(caret) || caret < 0 || caret > text.length) return;
		if (text !== mirror.dataset.harperGdocsNativeSnapshot || text !== mirror.textContent) return;
		return { target, text, caret };
	}
	const active = document.activeElement;
	if (isFormEl(active)) {
		if (
			!fw.hasTarget(active) ||
			active.disabled ||
			active.readOnly ||
			active.selectionStart == null ||
			active.selectionStart !== active.selectionEnd
		)
			return;
		return { target: active, text: active.value, caret: active.selectionStart };
	}
	const selection = document.getSelection();
	if (!selection?.isCollapsed || !selection.anchorNode || !active?.contains(selection.anchorNode))
		return;
	const anchor = selection.anchorNode;
	let target = anchor instanceof HTMLElement ? anchor : anchor.parentElement;
	if (
		!target?.isContentEditable ||
		target.closest('.gmail_quote, [disabled], [readonly], [aria-disabled=true], .cm-editor')
	)
		return;
	while (target && !fw.hasTarget(target)) target = target.parentElement;
	if (!target?.isContentEditable) return;
	const text = target.innerText;
	let caret = 0;
	if (text.includes('\n')) {
		const prefix = document.createRange();
		prefix.selectNodeContents(target);
		prefix.setEnd(anchor, selection.anchorOffset);
		caret = prefix.toString().length + prefix.cloneContents().querySelectorAll('br').length;
	}
	return { target, text, caret };
}

function currentFixes(fw: LintFramework) {
	const boxes = fw.getLastIgnorableLintBoxes();
	if (boxes.length < 2) return;
	const active = caretTarget(fw);
	if (!active) return;
	const { target, text, caret } = active;
	const start = caret ? text.lastIndexOf('\n', caret - 1) + 1 : 0;
	const newline = text.indexOf('\n', caret);
	const end = newline < 0 ? text.length : newline;
	const docs = isGoogleDocsPage();
	if (docs && /\p{Cc}/u.test(text.slice(start, end))) return;
	const candidates = boxes.filter(
		({ source, lint, range }) =>
			source === target &&
			lint.source === text &&
			lint.suggestions.length > 0 &&
			lint.span.start >= start &&
			lint.span.end <= end &&
			lint.span.start < lint.span.end &&
			text.slice(lint.span.start, lint.span.end) === lint.problem_text &&
			(docs || isFormEl(target) || range?.toString() === lint.problem_text),
	);
	candidates.sort((a, b) => a.lint.span.start - b.lint.span.start);
	const fixes: IgnorableLintBox[] = [];
	let cursor = start;
	for (const box of candidates) {
		if (box.lint.span.start < cursor) continue;
		fixes.push(box);
		cursor = box.lint.span.end;
	}
	if (fixes.length > 1) return { target, fixes, text, docs };
}

function applyParagraph(fw: LintFramework) {
	const current = currentFixes(fw);
	if (!current) return;
	const { target, text, fixes, docs } = current;
	if (isFormEl(target) || docs) {
		const start = fixes[0].lint.span.start;
		const end = fixes[fixes.length - 1].lint.span.end;
		let result = '';
		let cursor = start;
		for (const { lint } of fixes) {
			result +=
				text.slice(cursor, lint.span.start) +
				applySuggestion(
					lint.problem_text,
					{ start: 0, end: lint.problem_text.length },
					lint.suggestions[0],
				);
			cursor = lint.span.end;
		}
		if (isFormEl(target)) {
			target.setSelectionRange(start, end);
			document.execCommand('insertText', false, result);
		} else {
			void window.__harperGoogleDocsBridgeClient
				?.replaceText(start, end, result, text.slice(start, end), '', '', {
					rangeSource: 'native-utf16-v1',
					nativeSnapshot: text,
				})
				.catch(() => false);
		}
		return;
	}
	for (const box of fixes.reverse()) {
		const { span, problem_text, suggestions } = box.lint;
		if (
			!target.isConnected ||
			!target.isContentEditable ||
			getRangeForTextSpan(target, span as Span)?.toString() !== problem_text
		)
			break;
		box.applySuggestion(suggestions[0]);
	}
}

export function installParagraphFixes(fw: LintFramework) {
	let button: HTMLButtonElement | undefined;
	let pending = false;
	function refresh() {
		pending = false;
		const current = currentFixes(fw);
		if (!current) {
			button?.remove();
			return;
		}
		if (!button) {
			button = document.createElement('button');
			button.type = 'button';
			button.title = 'Apply the first suggestion for each issue in this paragraph';
			button.style.cssText =
				'all:initial;position:fixed;z-index:2147483646;padding:6px 11px;border-radius:999px;background:#00775d;color:white;font:600 13px system-ui;white-space:nowrap;cursor:pointer;box-shadow:0 2px 8px #001c2933';
			button.onmousedown = (event) => event.preventDefault();
			button.onclick = (event) => {
				if (!event.isTrusted) return;
				applyParagraph(fw);
				button?.remove();
				void fw.update();
			};
		}
		const label = `Fix all (${current.fixes.length})`;
		if (button.textContent !== label) button.textContent = label;
		const first = current.fixes[0];
		const { right } = current.target.getBoundingClientRect();
		if (first.y < 0 || first.y > innerHeight || right < 0) {
			button.remove();
			return;
		}
		button.style.right = `${Math.max(6, innerWidth - right)}px`;
		button.style.top = `${first.y > 40 ? first.y - 36 : first.y + first.height + 8}px`;
		if (!button.isConnected) document.documentElement.append(button);
	}
	function schedule() {
		if (pending) return;
		pending = true;
		requestAnimationFrame(() => requestAnimationFrame(refresh));
	}
	for (const event of ['focusin', 'focusout', 'selectionchange', 'input', 'scroll', 'resize']) {
		window.addEventListener(event, schedule, true);
	}
	return schedule;
}
