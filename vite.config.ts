import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: adapter({ fallback: '200.html' })
		})
	],
	// Deployed, the app's Worker answers /signal itself; in development `pnpm dev:signal` does.
	server: { proxy: { '/signal': { target: 'http://localhost:8787', ws: true } } },
	// The release tooling under .github has its own node:test suite (pnpm test:release).
	test: { include: ['src/**/*.test.ts'] }
});
