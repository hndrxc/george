import type { ChatMessage } from '../src/chat.ts';
import { checkerMessages, strictPrompt } from '../src/checker.ts';
import { type RewriteTone, rewriteMessages, rewriteTones } from '../src/rewrite.ts';
import type { Row } from './types.ts';

export function conversation(row: Row): ChatMessage[] {
	const messages = (rewriteTones as readonly string[]).includes(row.task)
		? rewriteMessages(row.task as RewriteTone, row.input)
		: checkerMessages(strictPrompt, '', row.input);
	return [...messages, { role: 'assistant', content: row.output }];
}
