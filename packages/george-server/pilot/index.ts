import { fileURLToPath } from 'node:url';
import { runPilot } from './pipeline.ts';
import { teachers } from './teacher.ts';

const [action = 'status', teacherName = 'qwen', ...extra] = process.argv.slice(2);
if (extra.length) throw new Error('Only one pilot action is allowed.');
if (!Object.hasOwn(teachers, teacherName))
	throw new Error(`Unknown teacher '${teacherName}'. Choose qwen, deepseek-none or deepseek-low.`);
const teacher = teachers[teacherName as keyof typeof teachers];
const dir = fileURLToPath(
	new URL(teacherName === 'qwen' ? './run/' : `./run/${teacherName}/`, import.meta.url),
);

try {
	const summary = await runPilot(
		dir,
		action,
		teacher,
		action === 'generate' || action === 'grade' ? process.env.DEEPINFRA_API_KEY : undefined,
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
