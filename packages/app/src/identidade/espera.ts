import { ErroDeRede } from '../api/erros'
import type { SituacaoDaIdentidade } from '../api/tipos'

/** A 04E pergunta a cada 3 s (spec); a API vai à Didit no máximo a cada 5 s por sessão. */
export const INTERVALO_DA_ESPERA_MS = 3000
/** Depois de 2 minutos, a espera vira "a gente avisa por e-mail" e o cliente vê os imóveis. */
export const LIMITE_DA_ESPERA_MS = 120_000

/** `PAROU`: a tela saiu no meio (o Voltar, ou a sessão que caiu). Quem esperava não faz mais nada. */
export type FimDaEspera = SituacaoDaIdentidade | 'DEMOROU' | 'PAROU'

type Opcoes = {
	intervaloMs?: number
	limiteMs?: number
	dormir?: (ms: number) => Promise<void>
	agora?: () => number
	/** Desligado no cleanup do efeito da 04E (revisão do plano, J3). */
	sinal?: AbortSignal
	/** O prazo de cada consulta (o que resta dos 2 minutos), que acorda cedo quando o sinal desliga. Os testes trocam. */
	prazo?: (ms: number, sinal: AbortSignal) => Promise<void>
}

/** Dorme o intervalo, mas acorda na hora se a tela sair: o laço não fica 3 s pendurado depois do Voltar. */
const dormirDeVerdade = (sinal?: AbortSignal) => (ms: number) =>
	new Promise<void>(acordar => {
		const t = setTimeout(acordar, ms)
		sinal?.addEventListener(
			'abort',
			() => {
				clearTimeout(t)
				acordar()
			},
			{ once: true },
		)
	})

/**
 * Pergunta a decisão até ela chegar, uma pergunta por vez (a próxima só sai depois da resposta e do intervalo). A
 * rede que cai não interrompe; erro da API sobe para a rota. Com o `sinal` desligado, para antes de perguntar e antes
 * de devolver a decisão, e devolve `PAROU`.
 */
export async function esperarDecisao(
	consultar: () => Promise<SituacaoDaIdentidade>,
	{
		intervaloMs = INTERVALO_DA_ESPERA_MS,
		limiteMs = LIMITE_DA_ESPERA_MS,
		sinal,
		dormir = dormirDeVerdade(sinal),
		prazo = (ms, s) => dormirDeVerdade(s)(ms),
		// o relógio monotônico: o do aparelho ajustado no meio não encurta nem estica os 2 minutos (revisar-pr, #189)
		agora = () => performance.now(),
	}: Opcoes = {},
): Promise<FimDaEspera> {
	const inicio = agora()
	for (;;) {
		if (sinal?.aborted) return 'PAROU'
		// a consulta corre contra o que resta do prazo e contra a saída da tela: o pedido sem resposta (rede ruim; o `pedir`
		// não tem prazo) não segura os 2 minutos (revisão da #301)
		const desta = new AbortController()
		const parar = () => desta.abort()
		sinal?.addEventListener('abort', parar, { once: true })
		try {
			const restante = Math.max(limiteMs - (agora() - inicio), 0)
			const situacao = await Promise.race([consultar(), prazo(restante, desta.signal).then(() => null)])
			if (sinal?.aborted) return 'PAROU'
			if (situacao === null) return 'DEMOROU'
			if (situacao !== 'AGUARDANDO') return situacao
		} catch (erro) {
			if (sinal?.aborted) return 'PAROU'
			// sem rede, a espera continua; erro da API (sessão que acabou) sobe para a rota
			if (!(erro instanceof ErroDeRede)) throw erro
		} finally {
			// o prazo desta consulta não fica pendurado
			sinal?.removeEventListener('abort', parar)
			desta.abort()
		}
		if (agora() - inicio >= limiteMs) return 'DEMOROU'
		await dormir(intervaloMs)
	}
}
