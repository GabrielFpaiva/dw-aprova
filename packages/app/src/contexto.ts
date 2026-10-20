import type { QueryClient } from '@tanstack/react-query'
import { criarCliente, renovarPelaApi } from './api/cliente'
import { cofreDaPlataforma } from './api/cofreDaPlataforma'
import { type Api, criarApi } from './api/rotasDaApi'
import { Sessao } from './api/sessao'
import type { verificarPeloProvedor } from './identidade/verificacao'

export type Contexto = {
	queryClient: QueryClient
	sessao: Sessao
	api: Api
	/** A verificação da Didit; os testes passam a de mentira. Sem ela, a rota usa `verificarPeloProvedor`. */
	verificar?: typeof verificarPeloProvedor
}

export const CHAVES = {
	jornada: ['jornada'] as const,
	vitrine: ['vitrine'] as const,
	imovel: (id: string) => ['imovel', id] as const,
	minhaCompra: ['minha-compra'] as const,
	meusDados: ['meus-dados'] as const,
	meusDocumentos: ['meus-documentos'] as const,
	identidade: ['identidade'] as const,
}

export function criarDependencias(base = import.meta.env.VITE_API_URL as string) {
	const sessao = new Sessao(cofreDaPlataforma(), renovarPelaApi(base))
	const api = criarApi(criarCliente({ base, sessao }))
	return { sessao, api }
}
