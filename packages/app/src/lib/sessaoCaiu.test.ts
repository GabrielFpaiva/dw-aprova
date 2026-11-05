import { describe, expect, it } from 'bun:test'
import { QueryClient } from '@tanstack/react-query'
import { ErroDaApi, ErroDeRede } from '../api/erros'
import { criarAoErroDeSessao } from './sessaoCaiu'

describe('a sessão que cai em qualquer leitura ou escrita', () => {
	it('limpa o cache antes de ir à abertura com o aviso: quem entra depois não vê os dados de quem saiu', () => {
		const queryClient = new QueryClient()
		queryClient.setQueryData(['jornada'], { estado: 'PODE_CONTINUAR' })
		const idas: unknown[] = []
		const aoErro = criarAoErroDeSessao({
			queryClient,
			irParaAbertura: () => {
				idas.push(queryClient.getQueryData(['jornada']))
			},
		})
		aoErro(new ErroDaApi(401, 'SESSAO_INVALIDA'))
		expect(idas).toEqual([undefined])
	})

	it('outro erro não tira ninguém da tela', () => {
		const queryClient = new QueryClient()
		let foi = false
		let esvaziou = false
		const aoErro = criarAoErroDeSessao({
			queryClient,
			irParaAbertura: () => {
				foi = true
			},
			push: {
				encerrar: () => {
					esvaziou = true
				},
			},
		})
		aoErro(new ErroDaApi(404, 'EMPREENDIMENTO_NAO_ENCONTRADO'))
		aoErro(new ErroDeRede())
		expect(foi).toBe(false)
		expect(esvaziou).toBe(false)
	})

	/**
	 * Task 112: os avisos do sino são de quem estava na sessão, como o cache. Codex na #340: esvaziar só a caixa deixava o
	 * push ligado, e o aviso seguinte a enchia de novo na abertura; a sessão que cai encerra o push como o "Sair".
	 */
	it('encerra o push do sino (caixa vazia e entrada desligada) antes de ir à abertura', () => {
		const ordem: string[] = []
		const aoErro = criarAoErroDeSessao({
			queryClient: new QueryClient(),
			irParaAbertura: () => void ordem.push('abertura'),
			push: { encerrar: () => void ordem.push('sino') },
		})
		aoErro(new ErroDaApi(401, 'SESSAO_INVALIDA'))
		expect(ordem).toEqual(['sino', 'abertura'])
	})
})
