export type FimDaVerificacao = 'concluida' | 'cancelada' | 'falhou'

/** O pedaço do `@didit-protocol/sdk-web` que o app usa: o singleton, o início e o fim. */
export type SdkDaDidit = {
	DiditSdk: {
		shared: {
			onComplete?: (resultado: { type: 'completed' | 'cancelled' | 'failed' }) => void
			startVerification(opcoes: {
				url: string
				configuration?: { closeModalOnComplete?: boolean; showExitConfirmation?: boolean }
			}): void
		}
	}
}

/** O SDK é carregado só aqui, para não pesar a abertura do app. */
const carregarSdk = (): Promise<SdkDaDidit> => import('@didit-protocol/sdk-web') as Promise<SdkDaDidit>

/**
 * Abre a verificação da Didit (task 29, frente 4): o SDK web em modal, no navegador e no APK (o WebView do
 * Capacitor). O resultado do cliente nunca decide nada (a Didit diz isso na doc): ele só leva à tela de espera, e a
 * decisão vem da API.
 *
 * Com o Mock da API (`provedor: 'MOCK'`, dev e e2e), não há tela da Didit: a verificação "termina" na hora, e o
 * cenário do Mock decide. O `url` da sessão não vai para log nem para armazenamento: só para o SDK.
 */
export async function verificarPeloProvedor(
	provedor: 'DIDIT' | 'MOCK',
	url: string,
	carregar: () => Promise<SdkDaDidit> = carregarSdk,
): Promise<FimDaVerificacao> {
	if (provedor === 'MOCK') return 'concluida'
	try {
		const { DiditSdk } = await carregar()
		return await new Promise<FimDaVerificacao>(resolver => {
			DiditSdk.shared.onComplete = resultado =>
				resolver(
					resultado.type === 'completed'
						? 'concluida'
						: resultado.type === 'cancelled'
							? 'cancelada'
							: 'falhou',
				)
			DiditSdk.shared.startVerification({
				url,
				configuration: { closeModalOnComplete: true, showExitConfirmation: true },
			})
		})
	} catch {
		// o SDK que não carrega (sem rede) ou não abre: a 04A diz que a verificação não abriu
		return 'falhou'
	}
}
