import { describe, expect, it } from 'bun:test'
import { ErroDaApi, ErroDeRede } from '../api/erros'
import type { SituacaoDaIdentidade } from '../api/tipos'
import { esperarDecisao } from './espera'

const relogio = () => {
	let t = 0
	return {
		agora: () => t,
		dormir: async (ms: number) => {
			t += ms
		},
	}
}

/** A API de mentira: cada pergunta leva a próxima resposta (a última se repete), e anota a hora de cada uma. */
const em = (r: ReturnType<typeof relogio>, ...respostas: (SituacaoDaIdentidade | Error)[]) => {
	const horas: number[] = []
	const consultar = async () => {
		horas.push(r.agora())
		const resposta = respostas[Math.min(horas.length - 1, respostas.length - 1)]
		if (resposta instanceof Error) throw resposta
		return resposta as SituacaoDaIdentidade
	}
	return { consultar, horas }
}

describe('a espera da decisão (04E)', () => {
	it('pergunta a cada 3 s até a decisão chegar', async () => {
		const r = relogio()
		const api = em(r, 'AGUARDANDO', 'AGUARDANDO', 'CONFIRMADO')
		expect(await esperarDecisao(api.consultar, r)).toBe('CONFIRMADO')
		expect(api.horas).toEqual([0, 3000, 6000])
	})

	it('desiste em 2 minutos: DEMOROU, sem pergunta depois do prazo', async () => {
		const r = relogio()
		const api = em(r, 'AGUARDANDO')
		expect(await esperarDecisao(api.consultar, r)).toBe('DEMOROU')
		expect(api.horas.at(-1)).toBe(120_000)
		expect(api.horas).toHaveLength(41)
	})

	it('a rede que cai no meio não interrompe a espera', async () => {
		const r = relogio()
		expect(await esperarDecisao(em(r, new ErroDeRede(), 'ROSTO_NAO_CONFIRMADO').consultar, r)).toBe(
			'ROSTO_NAO_CONFIRMADO',
		)
	})

	it('erro da API sobe (a sessão que acabou vai para a abertura)', async () => {
		const r = relogio()
		const erro = await esperarDecisao(em(r, new ErroDaApi(401, 'SESSAO_INVALIDA')).consultar, r).catch(e => e)
		expect(erro).toBeInstanceOf(ErroDaApi)
	})

	it('a tela que sai para a espera: nenhuma pergunta depois, e o fim é PAROU (revisão do plano, J3)', async () => {
		const r = relogio()
		const sinal = new AbortController()
		const api = em(r, 'AGUARDANDO')
		const dormir = async (ms: number) => {
			await r.dormir(ms)
			if (r.agora() === 6000) sinal.abort()
		}
		expect(await esperarDecisao(api.consultar, { ...r, dormir, sinal: sinal.signal })).toBe('PAROU')
		expect(api.horas).toEqual([0, 3000])
	})

	it('a decisão que chega depois de a tela sair também vira PAROU: quem esperava não navega mais', async () => {
		const r = relogio()
		const sinal = new AbortController()
		const consultar = async (): Promise<SituacaoDaIdentidade> => {
			sinal.abort()
			return 'ROSTO_NAO_CONFIRMADO'
		}
		expect(await esperarDecisao(consultar, { ...r, sinal: sinal.signal })).toBe('PAROU')
	})
})
