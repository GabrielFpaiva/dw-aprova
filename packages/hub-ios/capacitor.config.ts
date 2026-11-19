import type { CapacitorConfig } from '@capacitor/cli'

/** Casca: o app só carrega o Hub em produção. `www/` existe porque o Capacitor exige um `webDir`. */
const config: CapacitorConfig = {
	appId: 'br.com.dwimoveisjp.hub',
	appName: 'DW Hub',
	webDir: 'www',
	server: { url: 'https://www.dwimoveisjp.com.br/dwhub', cleartext: false },
	plugins: { PushNotifications: { presentationOptions: ['sound', 'alert'] } },
}

export default config
