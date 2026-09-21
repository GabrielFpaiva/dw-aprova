import type { StorybookConfig } from '@storybook/nextjs-vite'

/**
 * Storybook do site, hoje para uma coisa só: dar à régua de fidelidade (`bun fidelity`, na raiz)
 * cada tela do Hub renderizada com dado fixo, sem sessão e sem rede, para comparar com o
 * `design/dw-hub.pen`. Ver `fidelity.config.json` e a skill `fidelity`.
 */
const config: StorybookConfig = {
	stories: ['../app/**/*.stories.tsx', '../components/**/*.stories.tsx'],
	framework: { name: '@storybook/nextjs-vite', options: {} },
	staticDirs: ['../public'],
	core: { disableTelemetry: true },
}

export default config
