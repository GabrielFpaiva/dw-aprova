import type { StorybookConfig } from '@storybook/react-vite'

/**
 * Storybook do app, para a régua de fidelidade contra o `design/dw-aprova-e-hub.pen` (o `fidelity.config.json`
 * desta pasta). Cada tela tem story com dado fixo, sem rede.
 */
const config: StorybookConfig = {
	stories: ['../src/**/*.stories.tsx'],
	framework: { name: '@storybook/react-vite', options: {} },
	core: { disableTelemetry: true },
}

export default config
