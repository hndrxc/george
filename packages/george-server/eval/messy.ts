import type { Example } from './example.ts';

export default [
	{
		text: 'Me and Tom has finished the slides but nobody have checked them yet.',
		expected: 'Tom and I have finished the slides but nobody has checked them yet.',
	},
	{
		text: 'She dont think the prices is right on page two.',
		expected: 'She doesn’t think the prices are right on page two.',
	},
	{
		text: 'I has been waiting hear for an hour and the bus still havent came.',
		expected: 'I have been waiting here for an hour and the bus still hasn’t come.',
		accept: ['I’ve been waiting here for an hour and the bus still hasn’t come.'],
	},
	{
		text: 'Last night we eat at the new place and the foods was amazing.',
		expected: 'Last night we ate at the new place and the food was amazing.',
	},
	{
		text: 'Them boxes needs to go upstairs before the painters arrives.',
		expected: 'Those boxes need to go upstairs before the painters arrive.',
		accept: ['These boxes need to go upstairs before the painters arrive.'],
	},
	{
		text: 'Your welcome to borrow my drill if you brings it back on Sunday.',
		expected: 'You’re welcome to borrow my drill if you bring it back on Sunday.',
	},
	{
		text: 'He could of told us the store close early today.',
		expected: 'He could have told us the store closes early today.',
		accept: ['He could have told us the store closed early today.'],
	},
	{
		text: 'There dog runned across the road and scare the cyclist.',
		expected: 'Their dog ran across the road and scared the cyclist.',
	},
	{
		text: 'I can’t remember who’s jacket this are.',
		expected: 'I can’t remember whose jacket this is.',
	},
	{
		text: 'We seen two deers near the cabin yesterday.',
		expected: 'We saw two deer near the cabin yesterday.',
	},
	{
		text: 'The childrens was to tired to finish they’re homework.',
		expected: 'The children were too tired to finish their homework.',
	},
	{
		text: 'If I was you, I would of call the landlord right away.',
		expected: 'If I were you, I would have called the landlord right away.',
		accept: [
			'If I was you, I would have called the landlord right away.',
			'If I were you, I would call the landlord right away.',
			'If I was you, I would call the landlord right away.',
		],
	},
	{
		text: 'Neither of the printers work, so we has to use the one upstair.',
		expected: 'Neither of the printers works, so we have to use the one upstairs.',
		accept: ['Neither of the printers work, so we have to use the one upstairs.'],
	},
	{
		text: 'My sister live in Leeds and she visit us every months.',
		expected: 'My sister lives in Leeds and she visits us every month.',
	},
	{
		text: 'This are the keys what you left on the table.',
		expected: 'These are the keys that you left on the table.',
		accept: [
			'These are the keys you left on the table.',
			'These are the keys which you left on the table.',
		],
	},
	{
		text: 'He teached me how to fixed the sink last winter.',
		expected: 'He taught me how to fix the sink last winter.',
	},
	{
		text: 'Do you knows wear I can buy a cheap umbrella?',
		expected: 'Do you know where I can buy a cheap umbrella?',
	},
	{
		text: 'The plumber come yesterday but he don’t find the leak.',
		expected: 'The plumber came yesterday but he didn’t find the leak.',
	},
	{
		text: 'I am living here since 2019 and I likes it a lot.',
		expected: 'I have been living here since 2019 and I like it a lot.',
		accept: [
			'I have lived here since 2019 and I like it a lot.',
			'I’ve been living here since 2019 and I like it a lot.',
			'I’ve lived here since 2019 and I like it a lot.',
		],
	},
	{
		text: 'Everyone in the office were happy when the heating get fixed.',
		expected: 'Everyone in the office was happy when the heating got fixed.',
	},
	{
		text: 'Its been to long since we last speaked.',
		expected: 'It’s been too long since we last spoke.',
		accept: ['It has been too long since we last spoke.'],
	},
	{
		text: 'You should of seen there faces when the cake arrive.',
		expected: 'You should have seen their faces when the cake arrived.',
	},
	{
		text: 'One of my friend are moving to Chicago next week.',
		expected: 'One of my friends is moving to Chicago next week.',
	},
	{
		text: 'I didn’t knew that the meeting were cancelled.',
		expected: 'I didn’t know that the meeting was cancelled.',
	},
	{
		text: 'She sing better then anyone else in the choirs.',
		expected: 'She sings better than anyone else in the choir.',
	},
	{
		text: 'The bread taste funny, I think it have gone off.',
		expected: 'The bread tastes funny, I think it has gone off.',
		accept: ['The bread tastes funny. I think it has gone off.'],
	},
	{
		text: 'We needs to buy less apples next times.',
		expected: 'We need to buy fewer apples next time.',
		accept: ['We need to buy less apples next time.'],
	},
	{
		text: 'Him and me goes running every mornings.',
		expected: 'He and I go running every morning.',
	},
	{
		text: 'There was three missed call from you’re mother.',
		expected: 'There were three missed calls from your mother.',
	},
	{
		text: 'The weather have been terrible, so we has stayed inside.',
		expected: 'The weather has been terrible, so we have stayed inside.',
		accept: ['The weather has been terrible, so we’ve stayed inside.'],
	},
	{
		text: 'I lended him my book and he never gived it back.',
		expected: 'I lent him my book and he never gave it back.',
	},
	{
		text: 'Does anybody knows if the gym open on Mondays?',
		expected: 'Does anybody know if the gym opens on Mondays?',
		accept: ['Does anybody know if the gym is open on Mondays?'],
	},
	{
		text: 'The lights was still on when we leaved the building.',
		expected: 'The lights were still on when we left the building.',
	},
	{
		text: 'She were suppose to call me but she forget.',
		expected: 'She was supposed to call me but she forgot.',
	},
	{
		text: 'This recipe call for two egg and a cups of milk.',
		expected: 'This recipe calls for two eggs and a cup of milk.',
	},
	{
		text: 'We was going to loose the game until Jamal score twice.',
		expected: 'We were going to lose the game until Jamal scored twice.',
	},
	{
		text: 'My phone don’t charge propperly since I drop it.',
		expected: 'My phone hasn’t charged properly since I dropped it.',
		accept: ['My phone doesn’t charge properly since I dropped it.'],
	},
	{
		text: 'He always forget to locks the gate when he leave.',
		expected: 'He always forgets to lock the gate when he leaves.',
	},
	{
		text: 'Is there any childs coming too the party?',
		expected: 'Are there any children coming to the party?',
	},
	{
		text: 'The tickets costed more than we expect.',
		expected: 'The tickets cost more than we expected.',
	},
	{
		text: 'I hasn’t ate nothing since breakfast.',
		expected: 'I haven’t eaten anything since breakfast.',
	},
	{
		text: 'Our neighbours is very noisy and they doesn’t care.',
		expected: 'Our neighbours are very noisy and they don’t care.',
	},
	{
		text: 'These shoes is to small for my foots.',
		expected: 'These shoes are too small for my feet.',
	},
	{
		text: 'He drived all night and arrive just before dawn.',
		expected: 'He drove all night and arrived just before dawn.',
	},
	{
		text: 'What time do the train leaves for an airport?',
		expected: 'What time does the train leave for the airport?',
	},
	{
		text: 'I would of came earlier if I knowed.',
		expected: 'I would have come earlier if I had known.',
		accept: ['I would have come earlier if I’d known.', 'I would have come earlier if I knew.'],
	},
	{
		text: 'Most of the peoples in my class speaks Spanish.',
		expected: 'Most of the people in my class speak Spanish.',
	},
	{
		text: 'The manager want too speak with all of we tomorrow.',
		expected: 'The manager wants to speak with all of us tomorrow.',
	},
	{
		text: 'She have never saw snow before this trip.',
		expected: 'She had never seen snow before this trip.',
		accept: ['She has never seen snow before this trip.'],
	},
	{
		text: 'Both of the window was broke during the storm.',
		expected: 'Both of the windows were broken during the storm.',
	},
	{
		text: 'Me and my team is finalising the budget, it will be ready by tommorow.',
		expected: 'My team and I are finalising the budget, it will be ready by tomorrow.',
		accept: ['My team and I are finalising the budget. It will be ready by tomorrow.'],
	},
	{
		text: 'Please lets me know if this time work for you.',
		expected: 'Please let me know if this time works for you.',
	},
	{
		text: 'The client have ask for a updated quote by Friday.',
		expected: 'The client has asked for an updated quote by Friday.',
	},
	{
		text: 'I attach the files that you request on Monday.',
		expected: 'I attached the files that you requested on Monday.',
		accept: [
			'I have attached the files that you requested on Monday.',
			'I’ve attached the files that you requested on Monday.',
		],
	},
	{
		text: 'We has receive your order and it will ships tomorrow.',
		expected: 'We have received your order and it will ship tomorrow.',
		accept: [
			'We received your order and it will ship tomorrow.',
			'We’ve received your order and it will ship tomorrow.',
		],
	},
	{
		text: 'Our new intern don’t has access to the shared drives yet.',
		expected: 'Our new intern doesn’t have access to the shared drive yet.',
		accept: ['Our new intern doesn’t have access to the shared drives yet.'],
	},
	{
		text: 'Theres two open positions and both requires travel.',
		expected: 'There are two open positions and both require travel.',
	},
	{
		text: 'I were hoping you could gives me some feedbacks.',
		expected: 'I was hoping you could give me some feedback.',
	},
	{
		text: 'The invoices was sended to the wrong adress.',
		expected: 'The invoices were sent to the wrong address.',
	},
	{
		text: 'He don’t respond to my emails, witch is frustrating.',
		expected: 'He doesn’t respond to my emails, which is frustrating.',
	},
	{
		text: 'Can you explains why the numbers doesn’t match?',
		expected: 'Can you explain why the numbers don’t match?',
	},
	{
		text: 'We discuss about the contract last week and agree on the terms.',
		expected: 'We discussed the contract last week and agreed on the terms.',
	},
	{
		text: 'Each teams have to submit there plan by noon.',
		expected: 'Each team has to submit their plan by noon.',
		accept: ['Each team has to submit its plan by noon.'],
	},
	{
		text: 'I’m not sure weather the delivery have arrived.',
		expected: 'I’m not sure whether the delivery has arrived.',
	},
	{
		text: 'The reports contains several mistake that needs fixing.',
		expected: 'The reports contain several mistakes that need fixing.',
		accept: ['The report contains several mistakes that need fixing.'],
	},
	{
		text: 'She have been working hear for five year.',
		expected: 'She has been working here for five years.',
	},
	{
		text: 'Nobody know who leaved the door open.',
		expected: 'Nobody knows who left the door open.',
	},
	{
		text: 'I forget to told you that the office close at four.',
		expected: 'I forgot to tell you that the office closes at four.',
		accept: ['I forgot to tell you that the office closed at four.'],
	},
	{
		text: 'This project are taking more longer than we planned.',
		expected: 'This project is taking longer than we planned.',
	},
	{
		text: 'Their planning to launch it’s new app in June.',
		expected: 'They’re planning to launch their new app in June.',
		accept: ['They’re planning to launch its new app in June.'],
	},
	{
		text: 'He explained me the process, but I doesn’t understood it.',
		expected: 'He explained the process to me, but I didn’t understand it.',
		accept: ['He explained the process to me, but I don’t understand it.'],
	},
	{
		text: 'The users who reports the bug is still waiting.',
		expected: 'The users who reported the bug are still waiting.',
		accept: ['The users who report the bug are still waiting.'],
	},
	{
		text: 'Either the cables or the router are broke.',
		expected: 'Either the cables or the router is broken.',
		accept: ['Either the cables or the router are broken.'],
	},
	{
		text: 'We have less customer today then yesterday.',
		expected: 'We have fewer customers today than yesterday.',
		accept: ['We had fewer customers today than yesterday.'],
	},
	{
		text: 'The servers goes down twice last week and nobody notice.',
		expected: 'The servers went down twice last week and nobody noticed.',
	},
	{
		text: 'I look forward to here from you and meet the team.',
		expected: 'I look forward to hearing from you and meeting the team.',
	},
	{
		text: 'Priya and Marcus has agree to split the costs.',
		expected: 'Priya and Marcus have agreed to split the costs.',
		accept: ['Priya and Marcus agreed to split the costs.'],
	},
	{
		text: 'The instruction was clear, but we doesn’t followed them.',
		expected: 'The instructions were clear, but we didn’t follow them.',
	},
	{
		text: 'Its important that everyone bring there laptop.',
		expected: 'It’s important that everyone bring their laptop.',
		accept: ['It’s important that everyone brings their laptop.'],
	},
	{
		text: 'An hour ago he send me a links to the recording.',
		expected: 'An hour ago he sent me a link to the recording.',
	},
] satisfies Example[];
