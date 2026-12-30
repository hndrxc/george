import type { Example } from './example.ts';

export default [
	{
		before: 'Are you almost ready to leave for lunch?',
		text: "I'm almost ready — just give me two minutes to grab my jacket.",
	},
	{
		text: 'Can you send me the the updated agenda for tomorrow morning?',
		expected: 'Can you send me the updated agenda for tomorrow morning?',
	},
	{
		text: "That's quite all right, because it's better late than never and we saved you a seat.",
	},
	{
		before: 'Can you review the draft I shared this morning?',
		text: 'Thanks for jumping in — your edits made the proposal much clearer for everyone.',
	},
	{
		text: 'Your welcome to join us for lunch, but your running a bit late today.',
		expected: "You're welcome to join us for lunch, but you're running a bit late today.",
	},
	{
		text: 'I really, really appreciate you reviewing this so quickly today.',
	},
	{
		text: 'Do you want to grab coffee after we finish this draft together?',
	},
	{
		text: "She don't like working on Fridays, so we usually schedule our check-ins on Thursdays.",
		expected:
			"She doesn't like working on Fridays, so we usually schedule our check-ins on Thursdays.",
	},
	{
		text: 'The small team shared its final update with the whole office this morning.',
	},
	{
		before: 'Which day works best for the workshop next week?',
		text: "Tuesday works good for me, so let's book the room then.",
		expected: "Tuesday works well for me, so let's book the room then.",
	},
	{
		text: 'Shall we break the ice by introducing everyone before we start work?',
	},
	{
		text: 'I sent the revised file yesterday, and the client absolutely loved it.',
	},
	{
		before: 'We need to leave soon for our flight this evening.',
		text: 'How long it takes to get to the airport from here?',
		expected: 'How long does it take to get to the airport from here?',
	},
	{
		text: 'We should circle back on this tomorrow once everyone has weighed in.',
	},
	{
		text: "Our team finally submitted it's final report this afternoon after lunch.",
		expected: 'Our team finally submitted its final report this afternoon after lunch.',
	},
	{
		text: "Of course — I'm happy to hop on a quick call whenever you're free this afternoon.",
	},
	{
		text: "Let's split the remaining tasks so we can finish earlier today, shall we?",
	},
	{
		text: 'Yesterday, she walks into the meeting and quietly sat down beside me.',
		expected: 'Yesterday, she walked into the meeting and quietly sat down beside me.',
	},
	{
		before: 'What do you think about sharing the presentation slides after the call?',
		text: 'That makes sense to me, and I agree with your suggestion about sharing them with the wider team.',
	},
	{
		text: "I can't come tonight because I have too many homework to finish before tomorrow.",
		expected: "I can't come tonight because I have too much homework to finish before tomorrow.",
	},
] satisfies Example[];
