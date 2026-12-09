import { Capacitor } from '@capacitor/core'
import type { QueryClient } from '@tanstack/react-query'
import { criarCliente, renovarPelaApi } from './api/cliente'
import { cofreDaPlataforma } from './api/cofreDaPlataforma'
import { type Api, criarApi } from './api/rotasDaApi'
import { Sessao } from './api/sessao'
import type { ConferidorDeRosto } from './identidade/human'
import { type CaixaDeAvisos, criarCaixaDeAvisos } from './lib/avisos'
import { criarLembrete } from './push/lembrete'
import { suporteWeb } from './push/pluginWeb'
import { Push, pushLigado } from './push/push'

export type Contexto = {
	queryClient: QueryClient
	sessao: Sessao
	api: Api
	/** A Human que confere no celular; os testes e o e2e passam a de mentira. Sem ela, a rota usa `carregarHuman`. */
	conferidor?: () => Promise<ConferidorDeRosto>
	/** O push de visita; opcional, porque os testes montam o router sem ele. */
	push?: Push
	/** Os avisos de push deste aparelho, para o sino do Explorar (task 112); sem ela, o sino fica vazio. */
	avisos?: CaixaDeAvisos
}

export const CHAVES = {
	jornada: ['jornada'] as const,
	vitrine: ['vitrine'] as const,
	imovel: (id: string) => ['imovel', id] as const,
	minhaCompra: ['minha-compra'] as const,
	meusDados: ['meus-dados'] as const,
	pedidoDeExclusao: ['pedido-de-exclusao'] as const,
	meusDocumentos: ['meus-documentos'] as const,
	duda: ['duda'] as const,
	chatLigado: ['chat-ligado'] as const,
}

export function criarDependencias(base = import.meta.env.VITE_API_URL as string) {
	const sessao = new Sessao(cofreDaPlataforma(), renovarPelaApi(base))
	const api = criarApi(criarCliente({ base, sessao }))
	const nativo = Capacitor.isNativePlatform()
	const avisos = criarCaixaDeAvisos()
	const push = new Push({
		ligado: pushLigado(
			{ VITE_PUSH: import.meta.env.VITE_PUSH },
			{ nativo, webSuporta: !nativo && suporteWeb() },
		),
		// import dinâmico: sem o push ligado, nenhum plugin carrega (nem o Firebase da web)
		plugin: () =>
			nativo
				? import('./push/pluginNativo').then(m => m.pluginNativo)
				: import('./push/pluginWeb').then(m => m.pluginWeb),
		api,
		lembrete: criarLembrete(),
		caixa: avisos,
	})
	// o e2e troca a Human pela de mentira do `page.addInitScript`: o navegador do Playwright não tem rosto na câmera
	const conferidor =
		import.meta.env.VITE_CONFERIDOR_DE_MENTIRA === 'true'
			? async () => (window as unknown as { __conferidorDeMentira: ConferidorDeRosto }).__conferidorDeMentira
			: undefined
	return { sessao, api, push, avisos, conferidor }
}
