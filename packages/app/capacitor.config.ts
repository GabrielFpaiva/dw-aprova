import type { CapacitorConfig } from '@capacitor/cli'

/** O app no Android carrega o `dist/` do Vite; a origem é `https://localhost` (entra no `CORS_ORIGINS` da API). */
const config: CapacitorConfig = {
	appId: 'br.com.dwimoveisjp.app',
	appName: 'DW Imóveis JP',
	webDir: 'dist',
	android: {
		allowMixedContent: false,
		/**
		 * A Didit pede um user agent móvel genérico no WebView (docs.didit.me, WebView em iOS e Android): com a marca
		 * de WebView, a verificação não roda. Task 29, frente 4.
		 */
		overrideUserAgent:
			'Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
	},
	plugins: {
		// com o app aberto, o Android entrega o aviso ao app e não à bandeja: o alerta faz o plugin mostrar (review da #304)
		PushNotifications: { presentationOptions: ['sound', 'alert'] },
	},
}

export default config
