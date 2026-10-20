import type { CapacitorConfig } from '@capacitor/cli'

/** O app no Android carrega o `dist/` do Vite; a origem é `https://localhost` (entra no `CORS_ORIGINS` da API). */
const config: CapacitorConfig = {
	appId: 'br.com.dwimoveisjp.app',
	appName: 'DW Imóveis JP',
	webDir: 'dist',
	android: { allowMixedContent: false },
	plugins: {
		// com o app aberto, o Android entrega o aviso ao app e não à bandeja: o alerta faz o plugin mostrar (review da #304)
		PushNotifications: { presentationOptions: ['sound', 'alert'] },
	},
}

export default config
