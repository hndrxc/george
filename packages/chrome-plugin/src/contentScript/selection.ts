import { isFormEl, type LintFramework } from 'lint-framework';
import { isGoogleDocsPage } from './googleDocs';

export type WritingSelection = {
	text: string;
	rect: DOMRect;
	isCurrent: () => boolean;
	replace: (text: string) => Promise<boolean>;
};

function bounds(value: string, start: number, end: number) {
	const raw = value.slice(start, end);
	const text = raw.trim();
	if (!text) return;
	const left = start + raw.length - raw.trimStart().length;
	return { text, left, right: left + text.length };
}

function fieldRect(field: HTMLTextAreaElement | HTMLInputElement, start: number, end: number) {
	const rect = field.getBoundingClientRect();
	const style = getComputedStyle(field);
	const mirror = document.createElement('div');
	mirror.style.cssText =
		'all:initial;position:fixed;visibility:hidden;pointer-events:none;overflow-wrap:break-word';
	Object.assign(mirror.style, {
		font: style.font,
		letterSpacing: style.letterSpacing,
		lineHeight: style.lineHeight,
		padding: style.padding,
		boxSizing: 'border-box',
		width: `${field.clientWidth}px`,
		left: `${rect.left + field.clientLeft - field.scrollLeft}px`,
		top: `${rect.top + field.clientTop - field.scrollTop}px`,
		whiteSpace: field instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre',
	});
	const span = document.createElement('span');
	span.textContent = field.value.slice(start, end);
	mirror.append(field.value.slice(0, start), span);
	const host = document.createElement('div');
	host.attachShadow({ mode: 'closed' }).append(mirror);
	document.documentElement.append(host);
	const measured = span.getBoundingClientRect();
	host.remove();
	return measured.height ? measured : rect;
}

function docsSelection(): WritingSelection | undefined {
	const bridge = document.getElementById('harper-google-docs-main-world-bridge');
	const client = window.__harperGoogleDocsBridgeClient;
	if (!bridge || !client) return;
	const { harperSelectionStart: anchor, harperSelectionEnd: focus } = bridge.dataset;
	if (!anchor || !focus || anchor === focus) return;
	const start = Math.min(Number(anchor), Number(focus));
	const end = Math.max(Number(anchor), Number(focus));
	const nativeSnapshot = bridge.textContent ?? '';
	if (
		!Number.isInteger(start) ||
		!Number.isInteger(end) ||
		start < 0 ||
		end > nativeSnapshot.length
	)
		return;
	const range = bounds(nativeSnapshot, start, end);
	if (!range || /\p{Cc}|\p{Cs}/u.test(range.text)) return;
	const { text, left, right } = range;
	const anchorNode =
		document.querySelector('.kix-cursor-caret') ?? document.querySelector('.kix-appview-editor');
	if (!anchorNode) return;
	const isCurrent = () =>
		bridge.isConnected &&
		bridge.textContent === nativeSnapshot &&
		bridge.dataset.harperSelectionStart === anchor &&
		bridge.dataset.harperSelectionEnd === focus;
	return {
		text,
		rect: anchorNode.getBoundingClientRect(),
		isCurrent,
		replace: async (value) =>
			isCurrent() &&
			client
				.replaceText(left, right, value, text, '', '', {
					rangeSource: 'native-utf16-v1',
					nativeSnapshot,
				})
				.catch(() => false),
	};
}

function editingHost(node: Node) {
	let el = node instanceof HTMLElement ? node : node.parentElement;
	if (
		!el?.isContentEditable ||
		el.closest('.gmail_quote, [disabled], [readonly], [aria-disabled=true]')
	)
		return;
	while (el.parentElement?.isContentEditable) el = el.parentElement;
	return el;
}

export function readSelection(fw: LintFramework): WritingSelection | undefined {
	if (isGoogleDocsPage()) return docsSelection();
	const field = document.activeElement;
	if (isFormEl(field)) {
		const { selectionStart, selectionEnd, value } = field;
		if (
			!fw.hasTarget(field) ||
			selectionStart == null ||
			selectionEnd == null ||
			selectionStart === selectionEnd
		)
			return;
		const range = bounds(value, selectionStart, selectionEnd);
		if (!range) return;
		const { text, left, right } = range;
		const isCurrent = () =>
			field.isConnected &&
			fw.hasTarget(field) &&
			!field.disabled &&
			!field.readOnly &&
			field.value === value &&
			field.selectionStart === selectionStart &&
			field.selectionEnd === selectionEnd;
		return {
			text,
			rect: fieldRect(field, left, right),
			isCurrent,
			replace: async (value) => {
				if (!isCurrent()) return false;
				field.focus();
				field.setSelectionRange(left, right);
				return document.execCommand('insertText', false, value);
			},
		};
	}
	const selection = document.getSelection();
	if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return;
	const range = selection.getRangeAt(0).cloneRange();
	const editor = editingHost(range.startContainer);
	if (!editor || editor !== editingHost(range.endContainer)) return;
	const registered = (node: Node) => {
		let el = node instanceof HTMLElement ? node : node.parentElement;
		while (el && !fw.hasTarget(el) && el !== editor) el = el.parentElement;
		return !!el && fw.hasTarget(el);
	};
	if (!registered(range.startContainer) || !registered(range.endContainer)) return;
	if (range.cloneContents().querySelector('.gmail_quote,[contenteditable=false],img,video,iframe'))
		return;
	const raw = selection.toString();
	const text = raw.trim();
	if (!text) return;
	const original = editor.innerText;
	const snapshot = range.toString();
	const isCurrent = () =>
		editor.isConnected &&
		editor.isContentEditable &&
		editor.innerText === original &&
		registered(range.startContainer) &&
		registered(range.endContainer) &&
		range.toString() === snapshot;
	return {
		text,
		rect: range.getBoundingClientRect(),
		isCurrent,
		replace: async (value) => {
			if (!isCurrent()) return false;
			editor.focus();
			selection.removeAllRanges();
			selection.addRange(range);
			return document.execCommand(
				'insertText',
				false,
				raw.replace(text, () => value),
			);
		},
	};
}
