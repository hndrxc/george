const api = 'http://127.0.0.1:11434/api';

type Resident = {
	name: string;
	digest: string;
	size: number;
	size_vram: number;
	context_length: number;
	details: { quantization_level: string };
};

export async function residency(model: string) {
	const response = await fetch(`${api}/ps`, {
		redirect: 'error',
		signal: AbortSignal.timeout(5000),
	});
	if (!response.ok) throw new Error('Cannot inspect Ollama residency');
	const { models } = (await response.json()) as { models: Resident[] };
	const resident = models.find((entry) => entry.name === model);
	if (!resident) throw new Error(`Ollama did not load ${model}`);
	return {
		digest: resident.digest,
		quantization: resident.details.quantization_level,
		context: resident.context_length,
		vramMiB: Math.round(resident.size_vram / 2 ** 20),
		fullyOnGpu: resident.size_vram === resident.size,
		otherModelsLoaded: models.length - 1,
	};
}

export async function unload(model: string) {
	const response = await fetch(`${api}/generate`, {
		method: 'POST',
		redirect: 'error',
		signal: AbortSignal.timeout(30_000),
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ model, stream: false, keep_alive: 0 }),
	});
	await response.body?.cancel();
	if (!response.ok) throw new Error(`Cannot unload ${model}`);
}
