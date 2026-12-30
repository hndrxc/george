import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rewritePayload } from '../src/rewritePayload.ts';

function decodes(original: string, raw: string, expected: string) {
	assert.equal(rewritePayload(original, raw), expected, raw);
}

function rejects(original: string, raw: string) {
	assert.equal(rewritePayload(original, raw), null, raw);
}

test('returns plain text and exact matches unchanged', () => {
	decodes('Send it.', 'Send it.', 'Send it.');
	decodes('“Send it.”', '“Send it.”', '“Send it.”');
	decodes('{"TEXT":"Send it."}', '{"TEXT":"Send it."}', '{"TEXT":"Send it."}');
	decodes('Send it.', '  Please send it.  ', '  Please send it.  ');
	decodes('Send it.', '\nPlease send it.', '\nPlease send it.');
	decodes('She said hi.', 'She said "hi" now.', 'She said "hi" now.');
	rejects('Send it.', 'Please\x07 send it.');
	rejects('Send it.', '{"TEXT":"Please\\u202e send it."}');
	decodes('Send it.', 'Here: "Please send it."', 'Here: "Please send it."');
	decodes('Send it.', 'Here: {"TEXT":"Please send it."}', 'Here: {"TEXT":"Please send it."}');
	decodes('Send it.', '```\n"Please send it."\n```', '```\n"Please send it."\n```');
	decodes(
		'Send it.',
		'```json\n{"TEXT":"Please send it."}\n```',
		'```json\n{"TEXT":"Please send it."}\n```',
	);
});

test('decodes one JSON string and rejects malformed or unsafe strings', () => {
	decodes('Send it.', '"Please send it."', 'Please send it.');
	decodes('Send it.', '  "Please send it."  ', 'Please send it.');
	decodes('Send it.', '\n"Please send it."', 'Please send it.');
	decodes('Send it.', '"Please send it."\n', 'Please send it.');
	decodes('Send it.', '"Please send it." Done.', '"Please send it." Done.');
	decodes('Send it.', '"Please send it.', '"Please send it.');
	decodes('Send it.', '""', '');
	decodes('Send it.', '"  Please send it.  "', '  Please send it.  ');
	decodes('Send it.', '"Caf\\u00e9 \\u2014 ready"', 'Café — ready');
	decodes('Send it.', '"\\uD83D\\uDE00 ready"', '\u{1f600} ready');
	decodes('Send it.', '"Say \\"hi\\" then\\tgo\\nnow"', 'Say "hi" then\tgo\nnow');
	rejects('Send it.', '"a" "b"');
	rejects('Send it.', '"\\x41"');
	rejects('Send it.', '"\\u00G0"');
	rejects('Send it.', '"\\u041"');
	rejects('Send it.', '"a\x07b"');
	rejects('Send it.', '"\\u0007"');
	rejects('Send it.', '"\\u001f"');
	rejects('Send it.', '"\\u007f"');
	rejects('Send it.', '"\\u000d"');
	rejects('Send it.', '"\\ud800"');
	rejects('Send it.', '"\\udc00"');
	rejects('Send it.', '"\\ud800\\u0041"');
	rejects('Send it.', '"\\ud800x"');
	rejects('Send it.', '"\ud800ok"');
});

test('preserves straight quotes belonging to the original', () => {
	decodes('"Send it."', '"Please send it."', '"Please send it."');
	decodes('"Send it."', '  "Please send it."  ', '"Please send it."');
	decodes('"Send it."', '"She said "hi" loudly."', '"She said "hi" loudly."');
	decodes('"Send it."', '"\\"Please send it.\\""', '"Please send it."');
	decodes('“Send it.”', '"“Please send it.”"', '“Please send it.”');
	rejects('Send it.', '"\\"Please send it.\\""');
	rejects('Send it.', '"She said "hi" loudly."');
});

test('decodes one curly pair only when it is not integral or nested', () => {
	decodes('Send it.', '“Please send it.”', 'Please send it.');
	decodes('Send it.', '  “Please send it.”  ', 'Please send it.');
	decodes('Send it.', '\n“Please send it.”', 'Please send it.');
	decodes('Send it.', '“  Please send it.  ”', '  Please send it.  ');
	decodes('Send it.', '“”', '');
	decodes('Send it.', '“Please don’t delay.”', 'Please don’t delay.');
	decodes('“Send it.”', '“Please send it.”', '“Please send it.”');
	decodes('“Send it.”', '  “Please send it.”  ', '  “Please send it.”  ');
	decodes('Send it.', '“She said “hi” loudly.”', '“She said “hi” loudly.”');
	decodes('Send it.', '“Please send it.', '“Please send it.');
	decodes('Send it.', '“Please send it,” she said.', '“Please send it,” she said.');
	decodes('"Send it."', '“"Please send it."”', '"Please send it."');
	rejects('Send it.', '“"Please send it."”');
	rejects('Send it.', '“Please\x07 send it.”');
});

test('decodes only the exact TEXT object envelope', () => {
	decodes('Send it.', '{"TEXT":"Please send it."}', 'Please send it.');
	decodes('Send it.', '  { "TEXT" : "Please send it." }  ', 'Please send it.');
	decodes('Send it.', '{"TEXT":""}', '');
	decodes('Send it.', '{"TEXT":"  Please send it.  "}', '  Please send it.  ');
	decodes('Send it.', '{"TEXT":"Caf\\u00e9 \\u2014 ready"}', 'Café — ready');
	decodes('Send it.', '\n{"TEXT":"Please send it."}', 'Please send it.');
	rejects('Send it.', '{"TEXT":"\\u200b{send it}"}');
	rejects('Send it.', JSON.stringify({ TEXT: 'rewrite\\t: send it.' }));
	rejects('Send it.', '{"TEXT":"a","TEXT":"b"}');
	rejects('Send it.', '{"TEXT":"a","T\\u0045XT":"b"}');
	rejects('Send it.', '{"T\\u0045XT":"a"}');
	rejects('Send it.', '{"TEXT":"a","tone":"formal"}');
	rejects('Send it.', '{"text":"a"}');
	rejects('Send it.', '{"TEXT":"a"} Done.');
	decodes('Send it.', '{"TEXT":"a"}\n', 'a');
	decodes('Send it.', '{"TEXT":"a"}\t', 'a');
	rejects('Send it.', '{"TEXT":["a"]}');
	rejects('Send it.', '{"TEXT":{"TEXT":"a"}}');
	rejects('Send it.', '{"TEXT":1}');
	rejects('Send it.', '{"TEXT":null}');
	rejects('Send it.', '{"TEXT":"\\x41"}');
	rejects('Send it.', '{"TEXT":"\\ud800"}');
	rejects('Send it.', '{"TEXT":"\\u0007"}');
	rejects('Send it.', '{"TEXT":"\\"Please send it.\\""}');
	rejects('Send it.', '{"TEXT":"“Please send it.”"}');
	decodes('"Send it."', '{"TEXT":"\\"Please send it.\\""}', '"Please send it."');
	decodes('“Send it.”', '{"TEXT":"“Please send it.”"}', '“Please send it.”');
});

test('rejects array wrappers without decoding bracketed prose', () => {
	rejects('Send it.', '["Please send it."]');
	rejects('Send it.', '[1, 2]');
	decodes('Send it.', '[draft] Please send it.', '[draft] Please send it.');
	decodes('Send it.', '[draft]', '[draft]');
});
