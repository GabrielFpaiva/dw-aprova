import type { CapacitorConfig } from '@capacitor/cli'

/** Casca: o app só carrega o Hub em produção. `www/` existe porque o Capacitor exige um `webDir`. */
const config: CapacitorConfig = {
	appId: 'br.com.dwimoveisjp.hub',
	appName: 'DW Hub',
	webDir: 'www',
	// o site não declara `viewport-fit=cover`: o conteúdo precisa ficar dentro da área segura (barra de status e indicador)
	ios: { contentInset: 'always', backgroundColor: '#0b1b33' },
	android: { backgroundColor: '#0b1b33' },
	server: { url: 'https://www.dwimoveisjp.com.br/dwhub', cleartext: false },
	plugins: {
		PushNotifications: { presentationOptions: ['sound', 'alert'] },
		// Android: ícones claros nas barras, sobre o azul do fundo (o tema de dia os deixaria escuros)
		SystemBars: { style: 'DARK' },
	},
}

export default config
