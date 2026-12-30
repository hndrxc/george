import { fileURLToPath } from 'node:url';
import { runPilot } from './pipeline.ts';

const dir = fileURLToPath(new URL('./run/', import.meta.url));
const [action = 'status', ...extra] = process.argv.slice(2);
if (extra.length) throw new Error('Only one pilot action is allowed.');

try {
	const summary = await runPilot(
		dir,
		action,
		action === 'generate' ? process.env.DEEPINFRA_API_KEY : undefined,
	);
	console.log(JSON.stringify(summary));
	if (action === 'generate' && Object.values(summary.remaining).some(Boolean)) process.exitCode = 2;
} catch (error) {
	if (error instanceof SyntaxError)
		console.error('Invalid local pilot JSON; check the ledger and review file.');
	else if (error instanceof Error && 'code' in error && error.code === 'EEXIST')
		console.error('Pilot locked; check the owner in run/lock.');
	else console.error(error instanceof Error ? error.message : 'Pilot failed.');
	process.exitCode = 1;
}
