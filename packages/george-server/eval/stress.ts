import type { RewriteTone } from '../src/rewrite.ts';

export default {
	formal: [
		'Hey, I can’t promise Priya the $450 quote by Friday.',
		'yo, the draft at https://example.org/spec-v2 is locked til Thursday, don’t edit it ok?',
		'Tell Sam we won’t ship invoice INV-1842 til he pays the $1,200 balance by March 14.',
	],
	friendlier: [
		'Send Ana the updated contract by Tuesday at 3 pm.',
		'We can’t extend your trial past April 30, and we won’t waive the $75 fee.',
		'Legal wrote "do not forward the draft" — do not share https://example.org/draft-7 with clients yet.',
	],
	shorter: [
		'I just wanted to reach out to let you know that we will not be able to process your refund of $180 until after we have received the signed form from Marta, which we expect to get back by Friday.',
		'Please do not, under any circumstances, forward the message that says "delete all the old copies" to anyone outside the team before Monday, as that would cause a lot of unnecessary confusion for Priya and Omar.',
		'Send Daniel Chen the final report, which is currently available at https://example.org/reports/q3-final, before 5 pm on Wednesday, and please also make sure to attach the budget summary that covers the $2,400 overspend.',
	],
	clearer: [
		'The signing, by Priya, of the $450 quote cannot occur before Friday if, by that time, Ana has not finished the testing that Legal must review before he can give approval.',
		'After the upload of the file at https://example.org/upload/final, which cannot start until the $1,200 payment is confirmed by Omar, is finished, the link should be sent by you to Sam before noon on Thursday.',
		'The instruction, written by Legal as "hold all invoices over $500 until Jan 12," means that we cannot release the $800 payment to Northwind Traders before Priya confirms that the signed copy has been received.',
	],
} satisfies Record<RewriteTone, string[]>;
