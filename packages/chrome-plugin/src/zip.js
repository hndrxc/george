import { copyFile } from 'node:fs/promises';
import gulp from 'gulp';
import zip from 'gulp-zip';

const [, , target] = process.argv;
if (!target) {
	process.stderr.write('Specify a target filename as the first argument.\n');
	process.exit(1);
}

await copyFile('../../LICENSE', 'build/LICENSE');
await copyFile('LICENSE', 'build/LICENSE-extension');
gulp.src('build/**', { encoding: false }).pipe(zip(target)).pipe(gulp.dest('package'));
