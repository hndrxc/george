import { fileURLToPath } from 'node:url';
import { auditCorpus, runCorpus } from './corpus.ts';
import { exportCorpus } from './export.ts';
import { runPilot } from './pipeline.ts';
import { teachers } from './teacher.ts';

const [action = 'status', option, ...extra] = process.argv.slice(2);
if (extra.length) throw new Error('Only one pilot action is allowed.');
try {
	if (action === 'corpus') {
		const command = option ?? 'status';
		const dir = fileURLToPath(new URL('./run/', import.meta.url));
		const summary =
			command === 'export'
				? await exportCorpus(dir)
				: command === 'audit'
					? auditCorpus(dir)
					: await runCorpus(
							dir,
							command,
							command === 'build' || command === 'sample'
								? process.env.DEEPINFRA_API_KEY
								: undefined,
							console.log,
						);
		console.log(JSON.stringify(summary));
	} else {
		const teacherName = option ?? 'qwen';
		if (!Object.hasOwn(teachers, teacherName))
			throw new Error(
				`Unknown teacher '${teacherName}'. Choose qwen, deepseek-none or deepseek-low.`,
			);
		const teacher = teachers[teacherName as keyof typeof teachers];
		const dir = fileURLToPath(
			new URL(teacherName === 'qwen' ? './run/' : `./run/${teacherName}/`, import.meta.url),
		);
		const summary = await runPilot(
			dir,
			action,
			teacher,
			action === 'generate' || action === 'grade' ? process.env.DEEPINFRA_API_KEY : undefined,
		);
		console.log(JSON.stringify(summary));
		if (action === 'generate' && Object.values(summary.remaining).some(Boolean))
			process.exitCode = 2;
	}
} catch (error) {
	if (error instanceof SyntaxError)
		console.error('Invalid local pilot JSON; check the ledger and review file.');
	else if (error instanceof Error && 'code' in error && error.code === 'EEXIST')
		console.error('Pilot or corpus already exists or is locked. Check the run directory.');
	else console.error(error instanceof Error ? error.message : 'Pilot failed.');
	process.exitCode = 1;
}
