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
		const aoErro = criarAoErroDeSessao({ queryClient, irParaAbertura: () => (foi = true) })
		aoErro(new ErroDaApi(404, 'EMPREENDIMENTO_NAO_ENCONTRADO'))
		aoErro(new ErroDeRede())
		expect(foi).toBe(false)
	})
})
