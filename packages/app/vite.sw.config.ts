import { defineConfig } from 'vite'

/**
 * O service worker do aviso (`src/push/sw.ts`) num build à parte, depois do app: um arquivo só, em IIFE, na raiz do
 * `dist/`, porque o escopo do service worker é a pasta de onde ele é servido. Ver o docstring do `sw.ts`.
 */
export default defineConfig({
	build: {
		target: 'es2022',
		outDir: 'dist',
		emptyOutDir: false,
		copyPublicDir: false,
		lib: {
			entry: 'src/push/sw.ts',
			formats: ['iife'],
			name: 'swDoAviso',
			fileName: () => 'firebase-messaging-sw.js',
		},
	},
})
