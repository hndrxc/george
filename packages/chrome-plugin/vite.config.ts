import { crx } from '@crxjs/vite-plugin';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import copy from 'rollup-plugin-copy';
import sveltePreprocess from 'svelte-preprocess';
import { type ConfigEnv, loadEnv, type PluginOption, type UserConfig } from 'vite';
import analytics from './analytics.json' with { type: 'json' };
import manifest from './src/manifest';

export default function config({ mode }: Pick<ConfigEnv, 'mode'>): UserConfig {
	const browser = loadEnv(mode, process.cwd(), '').TARGET_BROWSER ?? 'chrome';
	if (
		analytics.starRatingOdds !== 0 ||
		analytics.suggestionActionsEnabled !== false ||
		analytics.includeContext !== false
	) {
		throw new Error('George requires all suggestion analytics to be disabled.');
	}
	if (browser !== 'chrome' && browser !== 'firefox') {
		throw new Error('UNSUPPORTED BROWSER TYPE');
	}

	console.log(`Building for ${browser}`);

	const production = mode === 'production';

	return {
		build: {
			minify: false,
			outDir: 'build',
			rollupOptions: {
				output: {
					chunkFileNames: 'assets/chunk-[hash].js',
				},
			},
		},
		plugins: [
			copy({
				hook: 'buildStart',
				targets: [
					{
						src: '../harper.js/dist/harper_wasm_bg.wasm',
						dest: './public/wasm',
					},
				],
			}) as unknown as PluginOption,
			tailwindcss(),
			crx({ manifest, browser }) as unknown as PluginOption,
			svelte({
				compilerOptions: {
					dev: !production,
				},
				preprocess: sveltePreprocess(),
			}),
		],
		resolve: {
			alias: {
				'@': path.resolve(import.meta.dirname, 'src'),
			},
		},
		legacy: {
			skipWebSocketTokenCheck: true,
		},
	};
}
