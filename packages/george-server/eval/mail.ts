import type { Example } from './example.ts';

export default [
	{
		text: 'I am available for a brief call on Thursday afternoon to discuss the revised timeline for the client onboarding project.',
	},
	{
		text: 'The list of approved vendors have been updated in the shared drive.',
		expected: 'The list of approved vendors has been updated in the shared drive.',
	},
	{
		text: 'Please find attached the quarterly budget summary that finance requested during our meeting last week.',
	},
	{
		text: 'Could you please confirm whether the conference room on the third floor is reserved for our vendor presentation tomorrow?',
	},
	{
		text: 'Could you please send contract to the legal department for review by Friday?',
		expected: 'Could you please send the contract to the legal department for review by Friday?',
	},
	{
		before: 'Hi Sarah, thanks for sending the agenda yesterday.',
		text: 'I have reviewed the agenda and added two items for discussion before our planning session on Monday.',
	},
	{
		text: 'A number of the applications from local candidates were submitted before the deadline on Friday.',
	},
	{
		text: 'We received a invoice for catering services yesterday afternoon.',
		expected: 'We received an invoice for catering services yesterday afternoon.',
	},
	{
		text: 'Thank you for your prompt reply regarding the delivery schedule for the office equipment.',
	},
	{
		text: 'I am writing to confirm that I am interested for the pricing proposal you sent last week.',
		expected:
			'I am writing to confirm that I am interested in the pricing proposal you sent last week.',
	},
	{
		text: 'The signed agreement is attached to this email so that our legal team can begin its review this afternoon.',
	},
	{
		text: 'Each of the proposals were reviewed by the committee on Tuesday.',
		expected: 'Each of the proposals was reviewed by the committee on Tuesday.',
	},
	{
		text: "We would like to reschedule Tuesday's status meeting to Wednesday morning if that time still works for everyone.",
	},
	{
		before: 'Hi Mark, could you check on the status of the purchase order?',
		text: 'I will follow up with procurement on Monday and let you know as soon as the purchase order is approved.',
	},
	{
		text: 'Please let me know if the attachments does not open correctly on your computer.',
		expected: 'Please let me know if the attachments do not open correctly on your computer.',
	},
	{
		text: 'Please let me know if you need any additional information about the travel reimbursement policy before you submit the form.',
	},
	{
		text: 'The vendor looks forward to work with us on the annual service contract.',
		expected: 'The vendor looks forward to working with us on the annual service contract.',
	},
	{
		text: 'We are very interested in the proposal and would like to discuss the implementation schedule next week.',
	},
	{
		before: 'Hi Daniel, I attached the signed agreement this morning.',
		text: 'I would appreciate if you could confirm receipt of the signed agreement.',
		expected: 'I would appreciate it if you could confirm receipt of the signed agreement.',
	},
	{
		text: 'I appreciate your patience while we finalize the contract details, and I will send the completed copy for your signature by the end of the week.',
	},
] satisfies Example[];
