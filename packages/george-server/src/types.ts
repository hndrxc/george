export type Sentence = {
	id: string;
	text: string;
	before?: string;
};

export type Edit = {
	start: number;
	end: number;
	replacement: string;
};

export type Check = (sentence: Sentence) => Promise<Edit[]>;
