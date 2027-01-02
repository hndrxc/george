import type { Example } from './example.ts';

export default [
	{
		text: 'Information about the May trainings will be share soon.',
		expected: 'Information about the May training will be shared soon.',
	},
	{
		text: 'If you hasn’t done so yet, please registers for the monthly MAS Office Hours series.',
		expected:
			'If you haven’t done so yet, please register for the monthly MAS Office Hours series.',
	},
	{
		text: 'Do you has a specific questions about how CTAs under MAS work?',
		expected: 'Do you have a specific question about how CTAs under MAS work?',
		accept: ['Do you have specific questions about how CTAs under MAS work?'],
	},
	{
		text: 'What is the most biggest challenge for vendors who uses CTAs on MAS?',
		expected: 'What is the biggest challenge for vendors who use CTAs on MAS?',
	},
	{
		text: 'We is setting our sights on ambitious goal ahead!',
		expected: 'We are setting our sights on ambitious goals ahead!',
	},
	{
		text: 'This do not impact our public-facing sites and it’s content.',
		expected: 'This does not impact our public-facing sites and their content.',
		accept: ['This does not impact our public-facing site and its content.'],
	},
	{
		text: 'Additional sign-on guidance are also provide in the Gateway FAQs.',
		expected: 'Additional sign-on guidance is also provided in the Gateway FAQs.',
	},
	{
		text: 'This training event are offer for Federal employees only.',
		expected: 'This training event is offered for Federal employees only.',
	},
	{
		text: 'To participates, you must registers using your .gov or .mil email address.',
		expected: 'To participate, you must register using your .gov or .mil email address.',
	},
	{
		text: 'Please helps us welcome the BLM State Office too Building 1A.',
		expected: 'Please help us welcome the BLM State Office to Building 1A.',
	},
	{
		text: 'The office issue permits to the general publics for various activity on federal BLM land.',
		expected:
			'The office issues permits to the general public for various activities on federal BLM land.',
	},
	{
		text: 'The lights will only be trigger for 13 seconds when a vehicle exit Building 1A, allowing drivers to turns safely.',
		expected:
			'The lights will only be triggered for 13 seconds when a vehicle exits Building 1A, allowing drivers to turn safely.',
	},
	{
		text: 'Please be aware off this new procedure as you arrives or leave the DFC through Gate 1.',
		expected:
			'Please be aware of this new procedure as you arrive or leave the DFC through Gate 1.',
	},
	{
		text: 'Read about some of the exciting project happen on the DFC campus.',
		expected: 'Read about some of the exciting projects happening on the DFC campus.',
	},
	{
		text: 'Contract employees is eligible provided they works full time with a specific agency.',
		expected:
			'Contract employees are eligible provided they work full time with a specific agency.',
	},
	{
		text: 'Softball bring people together for more then just games.',
		expected: 'Softball brings people together for more than just games.',
	},
	{
		text: 'If interested as a player, please sends the position you prefers to play.',
		expected: 'If interested as a player, please send the position you prefer to play.',
	},
	{
		text: 'The effort are on schedule and will be in places on Monday, June 10.',
		expected: 'The effort is on schedule and will be in place on Monday, June 10.',
	},
	{
		text: 'There will be opportunity throughout the training to submits questions on the process and receives live answers.',
		expected:
			'There will be opportunities throughout the training to submit questions on the process and receive live answers.',
	},
	{
		text: 'If none of these times works for you, the session will be record and upload on our external site.',
		expected:
			'If none of these times work for you, the session will be recorded and uploaded on our external site.',
		accept: [
			'If none of these times works for you, the session will be recorded and uploaded on our external site.',
		],
	},
	{
		text: 'Please keep a eye out for an email with you’re registration links.',
		expected: 'Please keep an eye out for an email with your registration links.',
	},
	{
		text: 'Due to the volume and QC reviews, we anticipates this process will takes a few day to complete.',
		expected:
			'Due to the volume and QC reviews, we anticipate this process will take a few days to complete.',
	},
	{
		text: 'Find the full lists of FAQs on are website at this link.',
		expected: 'Find the full list of FAQs on our website at this link.',
		accept: ['Find the full lists of FAQs on our website at this link.'],
	},
	{
		text: 'In the interim, if you’re name is not on an OA, you can still reviews or approve depending on your current role.',
		expected:
			'In the interim, if your name is not on an OA, you can still review or approve depending on your current role.',
	},
	{
		text: 'When a payment schedule is create manually, you will continue to sees the BA040 line on the OA.',
		expected:
			'When a payment schedule is created manually, you will continue to see the BA040 line on the OA.',
	},
	{
		text: 'OASIS allow billing questions to be submit directly in the system for tracking purposes.',
		expected:
			'OASIS allows billing questions to be submitted directly in the system for tracking purposes.',
	},
	{
		text: 'That way, question are sended directly to the appropriate regional OASIS members.',
		expected: 'That way, questions are sent directly to the appropriate regional OASIS members.',
	},
	{
		text: 'We has also update our FAQs to reflect the reconfiguration changes.',
		expected: 'We have also updated our FAQs to reflect the reconfiguration changes.',
	},
	{
		text: 'This field can also then be sort and filter to helps segment the work.',
		expected: 'This field can also then be sorted and filtered to help segment the work.',
	},
	{
		text: 'Please note that you should not rejects an OA for been someone else’s territory.',
		expected: 'Please note that you should not reject an OA for being someone else’s territory.',
	},
	{
		text: 'Some user are reporting sees the old Portal layout.',
		expected: 'Some users are reporting seeing the old Portal layout.',
	},
	{
		text: 'We is pleased to debuts the OASIS Customer Bulletin.',
		expected: 'We are pleased to debut the OASIS Customer Bulletin.',
	},
	{
		text: 'Users can now views the notifications directly by click on the link.',
		expected: 'Users can now view the notifications directly by clicking on the link.',
	},
	{
		text: 'Please refers to the Customer Release Notes hear for further informations.',
		expected: 'Please refer to the Customer Release Notes here for further information.',
	},
	{
		text: 'GSA IT security require OASIS users to log into the system every 90 day to maintains their account.',
		expected:
			'GSA IT security requires OASIS users to log into the system every 90 days to maintain their account.',
	},
	{
		text: 'To ensure this don’t happen, we recommends setting a reminder to log in every 80 days.',
		expected:
			'To ensure this doesn’t happen, we recommend setting a reminder to log in every 80 days.',
	},
	{
		text: 'We’ve also update many of our how-to documents that is now available on our Resources page.',
		expected:
			'We’ve also updated many of our how-to documents that are now available on our Resources page.',
	},
	{
		text: 'We recognizes that some users may experiences issues when downloading tables in ZIP file format.',
		expected:
			'We recognize that some users may experience issues when downloading tables in ZIP file format.',
	},
	{
		text: 'When this occur, the download progress bar may remain stick at 5% and never finish.',
		expected:
			'When this occurs, the download progress bar may remain stuck at 5% and never finish.',
	},
	{
		text: 'Since the problem appear to be intermittent, another option is to try download the table again at a later time.',
		expected:
			'Since the problem appears to be intermittent, another option is to try downloading the table again at a later time.',
	},
	{
		text: 'Use ZIP downloads to gets flat, machine-readable files that includes GEOIDs.',
		expected: 'Use ZIP downloads to get flat, machine-readable files that include GEOIDs.',
	},
	{
		text: 'In the pop-up window, selects one of the radio button for Excel/CSV/ZIP and click the Download Data button.',
		expected:
			'In the pop-up window, select one of the radio buttons for Excel/CSV/ZIP and click the Download Data button.',
	},
	{
		text: 'By default, the option that match the table view is automatic selected.',
		expected: 'By default, the option that matches the table view is automatically selected.',
	},
	{
		text: 'This will triggers the download, which is indicate by a progress bar in the lower right.',
		expected:
			'This will trigger the download, which is indicated by a progress bar in the lower right.',
	},
	{
		text: 'Once the progress have reach 100%, the ZIP file appears with your downloads.',
		expected: 'Once the progress has reached 100%, the ZIP file appears with your downloads.',
	},
	{
		text: 'Follow us on our social media channel so you never misses an update.',
		expected: 'Follow us on our social media channels so you never miss an update.',
	},
	{
		text: 'Let us walks you through how too use our address search functionality.',
		expected: 'Let us walk you through how to use our address search functionality.',
	},
	{
		text: 'Enter the street address in the pop-up window, as good as the city/state or ZIP codes.',
		expected:
			'Enter the street address in the pop-up window, as well as the city/state or ZIP code.',
		accept: [
			'Enter the street address in the pop-up window, as well as the city/state or ZIP codes.',
		],
	},
	{
		text: 'View the address card, which contain a list of geographies the address fall within.',
		expected:
			'View the address card, which contains a list of geographies the address falls within.',
	},
	{
		text: 'You’re suggestions helps determine future improvements we implement.',
		expected: 'Your suggestions help determine future improvements we implement.',
	},
	{
		text: 'Don’t misses these statehood anniversaries happen this week!',
		expected: 'Don’t miss these statehood anniversaries happening this week!',
	},
	{
		text: 'We serves as the nation’s leading provider of quality data about it’s people and economy.',
		expected:
			'We serve as the nation’s leading provider of quality data about its people and economy.',
	},
	{
		text: 'Policy-makers, businesses, and the public uses our data to makes informed decisions.',
		expected: 'Policy-makers, businesses, and the public use our data to make informed decisions.',
	},
	{
		text: 'We actively engages with communities across the nation to seek out difference perspectives.',
		expected:
			'We actively engage with communities across the nation to seek out different perspectives.',
	},
	{
		text: 'Explore highlights from our recent outreach and learns why community engagement is so importance.',
		expected:
			'Explore highlights from our recent outreach and learn why community engagement is so important.',
	},
	{
		text: 'Four data profiles is available for all 435 congressional district on our website.',
		expected:
			'Four data profiles are available for all 435 congressional districts on our website.',
	},
	{
		text: 'Read our blog for a recap of our research so far and what we has learn.',
		expected: 'Read our blog for a recap of our research so far and what we have learned.',
		accept: ['Read our blog for a recap of our research so far and what we’ve learned.'],
	},
	{
		text: 'Did you celebrates the holidays with festive cozy wears?',
		expected: 'Did you celebrate the holidays with festive cozy wear?',
	},
	{
		text: 'In January, we had some excited new updates that is now live.',
		expected: 'In January, we had some exciting new updates that are now live.',
	},
	{
		text: 'We hopes that the addition of this new feature will enhances your experience.',
		expected: 'We hope that the addition of this new feature will enhance your experience.',
	},
	{
		text: 'You can views a table of currently availables datasets through data.census.gov.',
		expected: 'You can view a table of currently available datasets through data.census.gov.',
	},
	{
		text: 'Join us for a variety of workshops been hold in the coming months.',
		expected: 'Join us for a variety of workshops being held in the coming months.',
	},
	{
		text: 'World Population Day have been observe on July 11 every year since 1990.',
		expected: 'World Population Day has been observed on July 11 every year since 1990.',
	},
	{
		text: 'API keys is now require for all Census Data API calls.',
		expected: 'API keys are now required for all Census Data API calls.',
	},
	{
		text: 'The API key are a security measure that protect both the Census Bureau and you.',
		expected: 'The API key is a security measure that protects both the Census Bureau and you.',
	},
	{
		text: 'Users can accesses the address search widget direct here.',
		expected: 'Users can access the address search widget directly here.',
	},
	{
		text: 'We asked kids who recently visit Census Bureau HQ to draw what America mean to them.',
		expected:
			'We asked kids who recently visited Census Bureau HQ to draw what America means to them.',
	},
	{
		text: 'The country’s tax structure have changed significant since we began tracking it in 1902.',
		expected:
			'The country’s tax structure has changed significantly since we began tracking it in 1902.',
	},
	{
		text: 'Our staff has attend several conferences over the past few month and will continue participating in events.',
		expected:
			'Our staff has attended several conferences over the past few months and will continue participating in events.',
	},
	{
		text: 'These events gives us the opportunity to connects with data users, answer questions, and gather feedbacks.',
		expected:
			'These events give us the opportunity to connect with data users, answer questions, and gather feedback.',
	},
	{
		text: 'In this video, we gives you a tour off the filter panel.',
		expected: 'In this video, we give you a tour of the filter panel.',
	},
	{
		text: 'We wants to make it easy for you to does business with us.',
		expected: 'We want to make it easy for you to do business with us.',
	},
	{
		text: 'Social Security are there to provides support throughout life’s journey.',
		expected: 'Social Security is there to provide support throughout life’s journey.',
	},
	{
		text: 'Our blog explore several topic related to you, your life, and your benefits.',
		expected: 'Our blog explores several topics related to you, your life, and your benefits.',
	},
	{
		text: 'Our online services helps you find answer and manage your benefits from anywhere.',
		expected: 'Our online services help you find answers and manage your benefits from anywhere.',
	},
	{
		text: 'Check our website soon for detail about our upcomming webinar.',
		expected: 'Check our website soon for details about our upcoming webinar.',
	},
	{
		text: 'Manufacturing were the top sector in Puerto Rico by sale, value of shipments, and revenue.',
		expected:
			'Manufacturing was the top sector in Puerto Rico by sales, value of shipments, and revenue.',
	},
	{
		text: 'Thanks to everyone who attend last month’s session and ask questions.',
		expected: 'Thanks to everyone who attended last month’s session and asked questions.',
	},
	{
		text: 'Any registrations with a .com email address will not be process, and you will be remove from the webinar.',
		expected:
			'Any registrations with a .com email address will not be processed, and you will be removed from the webinar.',
	},
	{
		text: 'Generate insightful report with just a few click, making compliance a breeze.',
		expected: 'Generate insightful reports with just a few clicks, making compliance a breeze.',
	},
] satisfies Example[];
