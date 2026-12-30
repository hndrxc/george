import type { RewriteTone } from '../src/rewrite.ts';

export default {
	formal: [
		'Hey, can you send me the signed copy by Friday?',
		'I’m not gonna make it to the meeting today.',
		'Can you get back to Priya about the $450 quote?',
		'Thanks for sorting this out so fast!',
		'We messed up the shipping label and we’ll send a new one.',
		'Did you get the link I sent over at https://example.org/demo?',
	],
	friendlier: [
		'Send me the final draft by noon.',
		'You missed the attachment again.',
		'I need your comments on this before I can publish it.',
		'Tell Omar that the meeting starts at 2 pm on Monday.',
		'Your invoice is overdue by 12 days.',
		'This proposal does not address our concerns.',
	],
	shorter: [
		'I just wanted to reach out to see if you have had a chance to review the draft.',
		'At this point in time, we are unable to offer a refund for your purchase.',
		'Please be advised that the deadline for submissions is March 14.',
		'In order to save time, please send the files to Sam before the meeting.',
		'I am writing to let you know that the office will be closed tomorrow.',
		'Could you please take a moment to confirm whether or not the 3 items have shipped?',
	],
	clearer: [
		'The decision about whether to proceed is dependent on the completion of testing.',
		'If the file is missing, the person who sent the email is the one to ask for it.',
		'Please make sure that the changes that were requested by Ana are made before Friday.',
		'We cannot start until you sign the form, which we need before we can begin.',
		'After the upload finishes, which takes about 5 minutes, the page should be refreshed by you.',
		'The report that was due yesterday is the one that needs to be sent to the team first.',
	],
} satisfies Record<RewriteTone, string[]>;
