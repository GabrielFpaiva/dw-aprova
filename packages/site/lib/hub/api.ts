'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import useSWR, { type KeyedMutator, mutate } from 'swr'
// `cliente`, e não o índice `../auth`: o índice reexporta o `login.ts`, que lê o perfil por aqui (D-15)
import { obterClienteAuth } from '../auth/cliente'
import { comDestino } from '../auth/destino'
import { loginComSessaoEncerrada, sair } from '../auth/sair'
import { comecarAtividade } from './atividade'
import { cabecalhosDoModo } from './modo'
import { acompanharReleituraDaEscrita, relerSemRepetir } from './releituraDaEscrita'

/**
 * O cliente HTTP do Hub para a API (`packages/api`): `NEXT_PUBLIC_API_URL` + o token da sessão
 * Supabase em `Authorization: Bearer` — o mesmo contrato que a tela 05 e a raiz do Hub já
 * usavam, agora num lugar só.
 */
export class ErroDaApi extends Error {
	constructor(
		readonly status: number,
		readonly codigo: string | null,
		/**
		 * O que a resposta de erro trouxe além do código: os `publicDetails` do erro na API
		 * (`toHttpResponse`). Hoje só o 409 da A14 manda algo aqui, o `clienteId`.
		 */
		readonly detalhes: Readonly<Record<string, unknown>> = {},
	) {
		super(`API respondeu ${status}${codigo ? ` (${codigo})` : ''}`)
	}
}

/**
 * Campos que a API manda como data ISO. JSON não tem data: sem isto, `criadaEm` chega string.
 * O `em` sozinho é o das linhas do tempo (A04, A06, A08, C02) e da auditoria (A12).
 */
const CAMPO_DE_DATA = /^em$|(Em|Desde|Acesso)$/

export function reviverDatas(_chave: string, valor: unknown): unknown {
	if (
		typeof valor === 'string' &&
		/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valor) &&
		CAMPO_DE_DATA.test(_chave)
	) {
		return new Date(valor)
	}
	return valor
}

/**
 * O código de domínio de uma resposta de erro. A API manda `{ error: 'CODIGO' }` (`toHttpResponse`,
 * em `packages/api`); ler outro campo deixava todo `ErroDaApi` com código nulo, e a tela não tinha
 * como distinguir "CPF já cadastrado" de uma falha qualquer.
 */
export function codigoDoErro(corpo: unknown): string | null {
	if (typeof corpo !== 'object' || corpo === null) return null
	const { error } = corpo as { error?: unknown }
	return typeof error === 'string' ? error : null
}

/**
 * O corpo de erro sem o código: o que a API mandou junto (`publicDetails`). Corpo que não é objeto
 * não tem detalhe.
 */
export function detalhesDoErro(corpo: unknown): Readonly<Record<string, unknown>> {
	if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) return {}
	const { error: _codigo, ...detalhes } = corpo as Record<string, unknown>
	return detalhes
}

/**
 * Os códigos do que falhou depois de o usecase terminar — numa escrita, depois do commit
 * (`ERROS_DEPOIS_DA_ACAO`, no `Router` da API). A tela não pode mandar repetir: a ação pode estar
 * gravada.
 */
const DEPOIS_DA_ACAO = new Set(['SAIDA_INVALIDA', 'AUDITORIA_NAO_REGISTRADA'])

export function aAcaoPodeTerAcontecido(erro: unknown): boolean {
	return erro instanceof ErroDaApi && erro.codigo !== null && DEPOIS_DA_ACAO.has(erro.codigo)
}

/**
 * A resposta que diz que a sessão não vale mais. A API só responde 401 com `NAO_AUTENTICADO` (token
 * vencido ou revogado, ou perfil que não existe); a conta desativada é o 403 `CONTA_DESATIVADA`
 * (`desativouAConta`), e o outro 403 é papel sem permissão, com a sessão valendo.
 */
export function encerraASessao(status: number): boolean {
	return status === 401
}

/** A tela da conta desativada (task 106.9), fora de `(protegido)`. */
export const AVISO_DA_CONTA_DESATIVADA = '/dwhub/conta-desativada'

/** A conta existe e foi desativada pelo Gerente: toda rota do Hub responde 403 `CONTA_DESATIVADA`. */
export function desativouAConta(status: number, codigo: string | null): boolean {
	return status === 403 && codigo === 'CONTA_DESATIVADA'
}

/** Para onde uma resposta tira a pessoa do Hub: o login (sessão perdida) ou o aviso da conta desativada. */
export type SaidaDoHub = 'login' | 'aviso'

/**
 * A decisão, sem efeito: o primeiro que chega decide (`saindo`), e o outro não redireciona por cima. Na
 * própria tela do aviso o 403 não age: ela lê `/equipe/me`, recebe o 403 e recarregaria sem fim, gravando
 * um `acesso_negado` por volta.
 */
export function saidaDaResposta(
	status: number,
	codigo: string | null,
	{ saindo, pagina }: { saindo: SaidaDoHub | null; pagina: string },
): SaidaDoHub | null {
	if (saindo !== null) return null
	if (encerraASessao(status)) return 'login'
	if (desativouAConta(status, codigo) && pagina.replace(/\/$/, '') !== AVISO_DA_CONTA_DESATIVADA)
		return 'aviso'
	return null
}

let saindoDoHub: SaidaDoHub | null = null

/**
 * A sessão caiu com a pessoa no Hub: sai e vai ao login (anexo B, item 44). Sem isto, cada leitura
 * mostrava "Não foi possível carregar" com um "Tentar de novo" que dava 401 outra vez, sem fim.
 * É o mesmo "Sair" do menu (`lib/auth/sair.ts`), que recarrega de propósito: o cache das leituras de
 * quem saiu não fica para quem entra. Várias leituras falham juntas; sai uma vez só.
 *
 * A conta desativada vai ao aviso por `location.replace`, sem `signOut` aqui: o aviso confirma pela própria
 * leitura, guarda o e-mail da sessão para mostrar e só então encerra a sessão local (D-14). Recarregar
 * também tira o cache (task 106.9). Os dois levam a tela de onde a pessoa saiu (`?destino=`, §4): entrando
 * de novo, ou reativada, ela volta lá.
 */
function reagirAResposta(status: number, codigo: string | null): void {
	const saida = saidaDaResposta(status, codigo, { saindo: saindoDoHub, pagina: window.location.pathname })
	if (saida === null) return
	saindoDoHub = saida
	const aqui = `${window.location.pathname}${window.location.search}`
	if (saida === 'aviso') window.location.replace(comDestino(AVISO_DA_CONTA_DESATIVADA, aqui))
	else void sair(loginComSessaoEncerrada(aqui))
}

/**
 * A resposta crua de `/equipe/me` (a 05 e a porta provisória, fora do `chamarApi`) que diz conta
 * desativada leva ao mesmo aviso, pela mesma trava.
 */
export function levarAoAvisoDaContaDesativada(): void {
	reagirAResposta(403, 'CONTA_DESATIVADA')
}

/**
 * O Hub já está indo ao aviso: o layout não tenta ler o perfil de novo (o erro do perfil por
 * `CONTA_DESATIVADA` não é passageiro).
 */
export function levaAoAvisoDaContaDesativada(): boolean {
	return saindoDoHub === 'aviso'
}

/**
 * Só para teste (`contaDesativada.test.ts`): no navegador a trava não reabre, porque a página vai embora.
 * Sem isto, só o primeiro redirecionamento de cada arquivo de teste era observável.
 */
export function reiniciarTravaDeSaidaParaTeste(): void {
	saindoDoHub = null
}

async function tokenDaSessao(): Promise<string> {
	const { data } = await obterClienteAuth().auth.getSession()
	const token = data.session?.access_token
	if (!token) {
		reagirAResposta(401, 'NAO_AUTENTICADO')
		throw new ErroDaApi(401, 'NAO_AUTENTICADO')
	}
	return token
}

/** O que a leitura de `/equipe/me` fora do `chamarApi` encontrou. */
export type PerfilSemCache<T> =
	| { tipo: 'perfil'; perfil: T }
	| { tipo: 'conta-desativada'; email: string | null }
	| { tipo: 'sem-sessao' }
	| { tipo: 'falha'; email: string | null }

interface DependenciasDoPerfil {
	base: string | undefined
	sessao: () => Promise<{ token: string; email: string | null } | null>
	buscar: (url: string, init: RequestInit) => Promise<Response>
	/** O prazo da leitura: o do aviso por padrão; o login usa um mais curto (D-15). */
	prazoMs: number
}

/**
 * Quanto a leitura do perfil fora do `chamarApi` espera a API (§3). Sem prazo, uma resposta que não volta
 * deixava o aviso no "Carregando…" para sempre; estourado, é falha, com "Tentar de novo" e "Sair".
 */
export const PRAZO_DA_LEITURA_DO_PERFIL_MS = 15_000

/** O token e o e-mail da sessão do Supabase no navegador; o login passa o cliente que acabou de entrar. */
export async function sessaoDoNavegador(
	cliente: Pick<SupabaseClient, 'auth'> = obterClienteAuth(),
): Promise<{ token: string; email: string | null } | null> {
	const { data } = await cliente.auth.getSession()
	const token = data.session?.access_token
	return token ? { token, email: data.session?.user?.email ?? null } : null
}

/**
 * `GET /equipe/me` por `fetch` próprio, sem o redirecionamento do `chamarApi` e sem o cache: a tela do
 * aviso decide por ele (C-C12), e a 05 e a porta provisória o leem antes de o Hub montar. O e-mail é o
 * da sessão do Supabase no navegador, sem a API (D-13). Sem sessão e 401 são a mesma coisa para quem
 * lê: ir ao login. O login também a usa, logo depois da senha (D-15).
 */
export async function lerPerfilSemCache<T>(
	trocas: Partial<DependenciasDoPerfil> = {},
): Promise<PerfilSemCache<T>> {
	const { base, sessao, buscar, prazoMs }: DependenciasDoPerfil = {
		base: process.env.NEXT_PUBLIC_API_URL,
		sessao: () => sessaoDoNavegador(),
		buscar: (url, init) => fetch(url, init),
		prazoMs: PRAZO_DA_LEITURA_DO_PERFIL_MS,
		// `{ base: undefined }` troca de verdade: é o caso da URL que falta
		...trocas,
	}
	const daSessao = await sessao().catch(() => null)
	if (!daSessao) return { tipo: 'sem-sessao' }
	const falha = { tipo: 'falha', email: daSessao.email } as const
	if (!base) return falha
	try {
		const resposta = await buscar(`${base}/equipe/me`, {
			headers: { Authorization: `Bearer ${daSessao.token}`, ...cabecalhosDoModo() },
			// o prazo vale também para o corpo: o `text()` abaixo rejeita com o mesmo sinal
			signal: AbortSignal.timeout(prazoMs),
		})
		if (encerraASessao(resposta.status)) return { tipo: 'sem-sessao' }
		const corpo = lerCorpo(await resposta.text(), resposta.ok)
		if (desativouAConta(resposta.status, codigoDoErro(corpo)))
			return { tipo: 'conta-desativada', email: daSessao.email }
		if (!resposta.ok) return falha
		return { tipo: 'perfil', perfil: corpo as T }
	} catch {
		// rede, prazo estourado, ou sucesso que não é JSON: a tela oferece "Tentar de novo"
		return falha
	}
}

/**
 * O corpo de uma resposta, com as datas revividas. Erro que não é JSON — a página HTML do 502 do
 * Render com a API subindo — vira corpo nulo: sem isto, o `JSON.parse` lançava um `SyntaxError` e o
 * erro perdia o status, e a tela não sabia mais se era 5xx, 403 ou 401. Sucesso que não é JSON
 * continua lançando: é a API respondendo o que não devia.
 */
export function lerCorpo(texto: string, ok: boolean): unknown {
	if (!texto) return null
	if (ok) return JSON.parse(texto, reviverDatas)
	try {
		return JSON.parse(texto, reviverDatas)
	} catch {
		return null
	}
}

export async function chamarApi<T>(
	caminho: string,
	init: {
		metodo?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
		corpo?: unknown
		/** Cancela a leitura em voo: a busca da navbar (G01) cancela a anterior a cada tecla. */
		sinal?: AbortSignal
		/**
		 * A escrita não relê as telas abertas (`invalidaOCache`): o Gerente que se rebaixa sai da D03, e reler a
		 * D03 com o papel novo dava 403 por baixo da saída (review da #256). Quem pede cuida do que vem depois.
		 */
		semReler?: boolean
	} = {},
): Promise<T> {
	const base = process.env.NEXT_PUBLIC_API_URL
	if (!base) throw new Error('NEXT_PUBLIC_API_URL não configurada')
	const token = await tokenDaSessao()

	const resposta = await fetch(`${base}${caminho}`, {
		method: init.metodo ?? 'GET',
		headers: {
			Authorization: `Bearer ${token}`,
			...(init.corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
			// o modo corretor da gerente (task 118, passo 3): a API decide o papel por ele
			...cabecalhosDoModo(),
		},
		body: init.corpo === undefined ? undefined : JSON.stringify(init.corpo),
		signal: init.sinal,
	})
	const corpo = lerCorpo(await resposta.text(), resposta.ok)
	if (!resposta.ok) {
		const erro = new ErroDaApi(resposta.status, codigoDoErro(corpo), detalhesDoErro(corpo))
		// o código está no corpo: o 401 e o 403 `CONTA_DESATIVADA` tiram a pessoa do Hub, uma vez só
		reagirAResposta(erro.status, erro.codigo)
		// a escrita pode estar gravada: as telas releem, para a pessoa conferir antes de repetir
		if (invalidaOCache(init.metodo, init.semReler) && aAcaoPodeTerAcontecido(erro)) {
			esquecerReleiturasSozinhas()
			void relerAsLeituras()
		}
		throw erro
	}
	if (invalidaOCache(init.metodo, init.semReler)) {
		// a releitura que a escrita dispara é de alguém que clicou: acende a barra mesmo se uma
		// releitura sozinha do caminho ainda está em curso
		esquecerReleiturasSozinhas()
		void relerAsLeituras()
	}
	return corpo as T
}

/**
 * Uma escrita que deu certo pode mudar qualquer tela já lida (a etapa aparece no detalhe, na lista
 * e na visão geral), e mapear cada ação às leituras que ela afeta seria frágil. Então toda escrita
 * invalida o cache inteiro: as telas abertas releem por trás, as outras releem ao abrir.
 */
export function invalidaOCache(
	metodo: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' | undefined,
	semReler = false,
): boolean {
	return !semReler && metodo !== undefined && metodo !== 'GET'
}

/**
 * Menos o perfil (`/equipe/me`): nenhuma ação do Hub muda quem está logado, e uma falha ao relê-lo
 * fazia o `ExigePapel` desmontar a tela no meio da ação (auditoria de 29/09).
 */
export function releAposEscrita(chave: unknown): boolean {
	return chave !== '/equipe/me'
}

/**
 * Relê as leituras montadas (menos o perfil): o que a escrita faz, e o "Tentar de novo" da tela que
 * falhou, que antes recarregava a página inteira, com a splash (anexo B, item 18). O `recarregar`
 * que vem logo depois espera por esta releitura em vez de repetir o GET.
 */
export function relerAsLeituras(): Promise<void> {
	return acompanharReleituraDaEscrita(mutate(releAposEscrita))
}

/**
 * Um POST que devolve arquivo, não JSON (`resposta: 'arquivo'` na API): o download carimbado da
 * C07. O nome vem de quem chama — ler `content-disposition` pediria expor o header no CORS.
 */
export function baixarArquivo(caminho: string, corpo: unknown): Promise<Blob> {
	return buscarArquivo(caminho, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(corpo),
	})
}

/** O arquivo original para o visualizador (`GET /documentos/:id/arquivo`): sem carimbo, sem corpo. */
export function abrirArquivo(caminho: string): Promise<Blob> {
	return buscarArquivo(caminho, { method: 'GET' })
}

async function buscarArquivo(caminho: string, init: RequestInit): Promise<Blob> {
	const base = process.env.NEXT_PUBLIC_API_URL
	if (!base) throw new Error('NEXT_PUBLIC_API_URL não configurada')
	const token = await tokenDaSessao()

	const resposta = await fetch(`${base}${caminho}`, {
		...init,
		headers: { ...init.headers, Authorization: `Bearer ${token}`, ...cabecalhosDoModo() },
	})
	if (!resposta.ok) {
		const codigo = codigoDoErro(await resposta.json().catch(() => null))
		reagirAResposta(resposta.status, codigo)
		throw new ErroDaApi(resposta.status, codigo)
	}
	return resposta.blob()
}

export type Leitura<T> =
	| { estado: 'carregando' }
	| { estado: 'erro'; erro: Error }
	| { estado: 'pronta'; dados: T }

/** Quanto tempo uma leitura vale sem ir à API de novo. Passado isso, a tela relê por trás. */
export const VALIDADE_DA_LEITURA_MS = 60_000

/**
 * De quanto em quanto tempo uma leitura viva (`releSozinha`) relê com a aba à vista. Na reunião,
 * corretor e correspondente usam o Hub ao mesmo tempo, e a escrita de um só invalida o cache dele:
 * sem isto, o outro só via a ação depois de navegar ou dar F5 (anexo B, item 15).
 */
export const INTERVALO_DA_RELEITURA_MS = 30_000

/**
 * A volta das listas onde leads e clientes novos chegam pela ação de outra pessoa: o corretor que
 * cadastra, o envio do Gerente, o cliente que se cadastra pelo site. Com 30 s a lista parecia parada e
 * todo mundo dava F5 (pedido do Pablo, 06/10: entre 5 e 10 s).
 */
export const INTERVALO_DAS_LISTAS_DE_CHEGADA_MS = 5_000

/** Voltar o foco relê a leitura viva, mas não duas vezes neste intervalo: foco e desfoco vêm aos pares. */
export const INTERVALO_MINIMO_AO_VOLTAR_MS = 5_000

/**
 * Abrir a tela relê a leitura viva, mas não se outra tela releu o caminho agora há pouco: duas telas
 * que montam a mesma leitura no mesmo render (o próximo passo e o painel da negociação, na B16)
 * releem uma vez só.
 */
export const INTERVALO_MINIMO_AO_ABRIR_MS = 1_000

/**
 * As leituras que mudam pela ação de outra pessoa: as filas (visões gerais e listas de trabalho), a
 * negociação, o processo e os documentos. O caminho inteiro tem que bater — as abas de leitura do
 * detalhe (histórico, visitas, interesses) não entram. O perfil (`/equipe/me`) fica de fora de
 * propósito: nenhuma ação muda quem está logado, e a falha dele desmonta a tela pelo `ExigePapel`.
 * As demais (estoque, equipe, regras, preferências, auditoria) só mudam por quem está nelas.
 */
const LEITURAS_VIVAS: readonly RegExp[] = [
	/^\/hub\/(corretor|correspondente|gerente|dono)\/visao-geral(\?.*)?$/,
	/^\/hub\/(corretor|admin)\/clientes(\?.*)?$/,
	/^\/hub\/admin\/financiamentos(\?.*)?$/,
	/^\/hub\/(gerente|dono)\/leads(\?.*)?$/,
	// a esteira (task 130.1): os cartões andam pelo que a equipe faz
	/^\/hub\/gerente\/esteira(\?.*)?$/,
	// a aba Tráfego (task 130.6): o lead de anúncio chega a toda hora
	/^\/hub\/gerente\/trafego(\?.*)?$/,
	// a aba Duda (task 130.5): quem espera a equipe chega pelo Direct
	/^\/hub\/gerente\/duda(\?.*)?$/,
	// a B02 (task 63): o envio do Gerente chega com 5 minutos para aceitar, e não pode esperar um F5
	/^\/hub\/corretor\/leads(\?.*)?$/,
	// o selo da distribuição automática (21/12): a pausa automática e a da gerente chegam sem F5
	/^\/distribuicao$/,
	/^\/hub\/(corretor|admin)\/negociacoes\/[^/?]+$/,
	/^\/hub\/admin\/clientes\/[^/?]+$/,
	/^\/hub\/correspondente\/processos\/[^/?]+$/,
	// a aba Histórico da C02 (task 19): o corretor e o Gerente agem no processo enquanto ele a olha
	/^\/hub\/correspondente\/processos\/[^/?]+\/historico$/,
	// a C04 do corretor (task 66): o correspondente pode simular no mesmo processo enquanto ele confere
	/^\/hub\/corretor\/processos\/[^/?]+\/simulacao$/,
	/^\/clientes\/[^/?]+\/documentos$/,
	/^\/hub\/correspondente\/documentos\/[^/?]+$/,
	// a fila do financeiro (task 69): o Gerente e o financeiro registram as mesmas vendas, e a conformidade
	// do correspondente põe venda nova nela
	/^\/financeiros(\?.*)?$/,
	// a triagem que o Gerente delega ao correspondente (task 62) aparece na C01 dele sem F5
	/^\/hub\/correspondente\/triagens$/,
	// o follow-up mensal (task 71): o Gerente e o corretor de origem registram no mesmo cliente
	/^\/follow-ups$/,
	// o sino e a G02 (task 23): o aviso nasce da ação de outra pessoa; as preferências da G04 ficam de fora
	/^\/notificacoes(\?.*)?$/,
	// a fila das pré-aprovações e o bloco da ficha (task 29, frente 4): o cliente reenvia pelo app, o corretor confere
	/^\/pre-aprovacoes(\/[^/?]+)?$/,
]

export function releSozinha(chave: string | null): boolean {
	return chave !== null && LEITURAS_VIVAS.some(viva => viva.test(chave))
}

/** As listas de leads e de clientes (B02, A02, a carteira do corretor e a A03): releem mais depressa. */
const LISTAS_DE_CHEGADA: readonly RegExp[] = [
	/^\/hub\/(corretor|gerente|dono)\/leads(\?.*)?$/,
	/^\/hub\/(corretor|admin)\/clientes(\?.*)?$/,
]

/**
 * De quanto em quanto tempo a leitura viva relê com a tela aberta. A leitura que pede o próprio intervalo
 * (`OpcoesDaLeitura.intervalo`) fica com ele: o sino do corretor relê na volta da B02 (task 23).
 */
export function intervaloDaReleitura(chave: string, proprio?: number): number {
	if (proprio !== undefined) return proprio
	return LISTAS_DE_CHEGADA.some(lista => lista.test(chave))
		? INTERVALO_DAS_LISTAS_DE_CHEGADA_MS
		: INTERVALO_DA_RELEITURA_MS
}

/**
 * Quanto antes da volta inteira o intervalo ainda relê: o `setInterval` não bate no milissegundo, e
 * sem folga a leitura de uma tela só pularia uma volta sim, outra não.
 */
const FOLGA_DO_INTERVALO_MS = 1_000

/**
 * Se a leitura viva relê agora: pelo intervalo, por ter voltado o foco ou por ter aberto a tela. Só
 * com a aba à vista e o dado na tela: sem dado, a tela está no esqueleto ou no erro com "Tentar de
 * novo", e a releitura trocaria o erro pelo esqueleto a cada volta. Com outra releitura em curso, ela
 * já traz o novo.
 *
 * A leitura sem tela de erro (o sino, `releSemDado`) relê mesmo sem dado: ninguém vê o erro para
 * tentar de novo.
 *
 * Abrir a tela com o dado no cache relê: o cache vale `VALIDADE_DA_LEITURA_MS`, e o intervalo recomeça
 * a cada montagem, então quem ia e voltava da lista via o que tinha lido antes até dar F5.
 *
 * `msDesdeAUltima` é da última releitura sozinha do caminho, por qualquer tela: a mesma leitura
 * montada duas vezes (o próximo passo e o painel da negociação, na B16) relê uma vez por volta, e
 * não uma por tela (releitura entre usuários).
 */
export function deveRelerSozinha(
	motivo: 'intervalo' | 'foco' | 'abrir',
	tela: {
		visivel: boolean
		temDado: boolean
		relendo: boolean
		msDesdeAUltima: number
		releSemDado?: boolean
	},
	intervaloMs: number = INTERVALO_DA_RELEITURA_MS,
): boolean {
	if (!tela.visivel || (!tela.temDado && !tela.releSemDado) || tela.relendo) return false
	const minimo = {
		intervalo: intervaloMs - FOLGA_DO_INTERVALO_MS,
		foco: INTERVALO_MINIMO_AO_VOLTAR_MS,
		abrir: INTERVALO_MINIMO_AO_ABRIR_MS,
	}[motivo]
	return tela.msDesdeAUltima >= minimo
}

/**
 * Quando cada caminho releu sozinho pela última vez. É do módulo, não da tela: cada tela que monta a
 * leitura tem o seu intervalo e ouve o foco, e o foco chega a todas no mesmo instante.
 */
const ultimaReleituraSozinha = new Map<string, number>()

/**
 * Os caminhos relendo sozinhos agora, cada um com a marca de quem começou. É do módulo, não da tela,
 * pelo mesmo motivo do `ultimaReleituraSozinha`: a mesma leitura montada duas vezes (o próximo passo
 * e o painel da negociação, na B16) relê uma vez só, e a tela que não disparou a releitura também vê
 * o `isValidating` do SWR. Com a marca na tela, só quem disparou apagava a barra do topo; a outra
 * acendia a cada 30 s e a cada foco (#127).
 */
const relendoSozinhos = new Map<string, symbol>()
const ouvintesDaReleitura = new Set<() => void>()

function avisarReleitura() {
	for (const ouvir of ouvintesDaReleitura) ouvir()
}

/**
 * Marca o caminho como relendo sozinho; a função devolvida desmarca, ao fim da releitura (com
 * sucesso ou erro). Desmarca só a própria marca: se uma escrita já a esqueceu e outra releitura
 * sozinha marcou o caminho, o fim da primeira não apaga a da segunda.
 */
export function comecarReleituraSozinha(caminho: string): () => void {
	const marca = Symbol(caminho)
	relendoSozinhos.set(caminho, marca)
	avisarReleitura()
	return () => {
		if (relendoSozinhos.get(caminho) !== marca) return
		relendoSozinhos.delete(caminho)
		avisarReleitura()
	}
}

/** Se o caminho está relendo sozinho agora, para qualquer tela que o leia. */
export function estaRelendoSozinha(caminho: string | null): boolean {
	return caminho !== null && relendoSozinhos.has(caminho)
}

/** Uma escrita relê tudo por causa de um clique: nenhuma releitura em curso é mais "sozinha". */
export function esquecerReleiturasSozinhas(): void {
	if (relendoSozinhos.size === 0) return
	relendoSozinhos.clear()
	avisarReleitura()
}

function assinarReleitura(ouvir: () => void) {
	ouvintesDaReleitura.add(ouvir)
	return () => {
		ouvintesDaReleitura.delete(ouvir)
	}
}

/**
 * A barra do topo acende quando a tela relê com o dado anterior à vista: sem esqueleto, é ela quem
 * avisa. A releitura sozinha não acende: ninguém clicou em nada, e a barra piscaria a cada 30 s.
 */
export function acendeABarra(leitura: { relendo: boolean; temDado: boolean; sozinha: boolean }): boolean {
	return leitura.relendo && leitura.temDado && !leitura.sozinha
}

/**
 * O estado da leitura a partir do cache (SWR). Dado no cache aparece na hora, mesmo relendo por
 * trás, e continua na tela se a releitura falhar: depois de uma ação que deu certo, trocar a tela
 * pelo erro fazia a pessoa achar que a ação tinha falhado (auditoria de 29/09). Sem dado, o erro
 * vale enquanto não há nova tentativa em curso: durante ela, a tela volta a carregar — a releitura
 * do perfil no layout espera a resposta em vez de sair com o erro antigo.
 *
 * O cache é por caminho: caminho novo (outro empreendimento na troca de unidade da B08) não herda o
 * dado do anterior, para ninguém escolher a unidade de A com B selecionado. A lista recortada de outro
 * jeito (`manterAoTrocar`) mostra o `anterior` enquanto o recorte novo chega — mas, se ele falhar, é
 * erro: o recorte de antes na tela parecia o pedido, sem como tentar de novo (review da #227).
 */
export function estadoDoCache<T>(cache: {
	data: T | undefined
	error: Error | undefined
	isValidating: boolean
	/** O dado do caminho anterior, na lista que o mantém ao trocar (`manterAoTrocar`). */
	anterior?: T
}): Leitura<T> {
	if (cache.data !== undefined) return { estado: 'pronta', dados: cache.data }
	if (cache.error)
		return cache.isValidating ? { estado: 'carregando' } : { estado: 'erro', erro: cache.error }
	if (cache.anterior !== undefined) return { estado: 'pronta', dados: cache.anterior }
	return { estado: 'carregando' }
}

/**
 * Lê uma rota do Hub e devolve o estado da leitura, com `recarregar` para depois de uma ação.
 * Caminho `null` não lê nada e fica em `carregando` — a leitura que só existe com um diálogo aberto
 * (as unidades da troca, na B08).
 *
 * A leitura fica em cache no módulo, por caminho: voltar a uma tela lida há menos de
 * `VALIDADE_DA_LEITURA_MS` não vai à API, e depois disso mostra o que tinha enquanto relê. Duas
 * telas pedindo o mesmo caminho juntas fazem uma requisição só. O cache some no "Sair", que
 * recarrega a página (`lib/auth/sair.ts`). As leituras vivas (`releSozinha`) também releem ao abrir a
 * tela e com ela aberta, a cada `intervaloDaReleitura` e ao voltar o foco, para uma pessoa ver a ação
 * da outra.
 */
export interface OpcoesDaLeitura {
	/**
	 * A mesma lista recortada de outro jeito (aba, filtro, busca: B02, B10, A03, A15…): trocar de
	 * caminho mantém o dado anterior na tela até o novo chegar. Sem isso, cada clique numa aba voltava
	 * a tela inteira ao esqueleto e desmontava a busca no meio da digitação. Não serve para caminho de
	 * outra coisa (outro empreendimento na troca de unidade da B08).
	 *
	 * Não é o `keepPreviousData` do SWR: com ele o dado anterior chega como se fosse do caminho novo, e
	 * a falha do recorte novo sumia atrás dele (`estadoDoCache`).
	 */
	manterAoTrocar?: boolean
	/**
	 * A leitura à parte que só acrescenta um painel (as triagens da C01): a falha vira este vazio, e não
	 * erro (`leitorComVazio`). Com erro e sem dado, nem o SWR tenta de novo nem a leitura viva relê
	 * sozinha; com o vazio, a releitura segue, e o painel aparece quando a rota responder.
	 */
	vazioNaFalha?: unknown
	/**
	 * A volta da releitura sozinha, no lugar da que o caminho tem (`intervaloDaReleitura`). Só vale para
	 * leitura viva (`releSozinha`). O sino (task 23) é o mesmo caminho para todo papel e relê mais depressa
	 * para o corretor.
	 */
	intervalo?: number
	/**
	 * A leitura viva relê sozinha mesmo sem dado, depois de uma falha. Só para a que não tem tela de erro
	 * com "Tentar de novo": o sino (task 23) que falha na primeira leitura ficava apagado até um F5, e o
	 * lead de 5 minutos passava (review da #227).
	 */
	releSemDado?: boolean
	/**
	 * O dado do cache já veio da API agora há pouco, por outra leitura: abrir a tela não lê de novo. Só o perfil
	 * que o login acabou de ler (`usaOPerfilDoLogin`); sem dado no cache, não ler ao abrir deixaria a tela sem nada.
	 */
	semLerAoAbrir?: boolean
}

/**
 * O leitor que devolve `vazio` quando a rota não existe (o 404 da API de antes do deploy) ou a rede
 * cai. Os outros erros sobem: com o painel já na tela, o SWR mantém o dado e a releitura segue, em vez
 * de o painel sumir num 5xx de passagem (review da #187). A sessão perdida continua saindo: o
 * `chamarApi` sai antes de lançar.
 */
export function leitorComVazio<T>(vazio: T, ler: (caminho: string) => Promise<T> = chamarApi<T>) {
	return async (caminho: string): Promise<T> => {
		try {
			return await ler(caminho)
		} catch (erro) {
			if (erro instanceof ErroDaApi && erro.status !== 404) throw erro
			return vazio
		}
	}
}

/**
 * Confere o resultado deste GET e publica o dado no cache. `mutate()` sem dado e `relerSemRepetir`
 * escondem a falha; a promessa do leitor, com `throwOnError`, preserva o resultado (review da #226).
 * Uma releitura global em curso não comprova que este caminho foi atualizado.
 */
export async function relerComResultado<T>(
	caminho: string | null,
	atualizar: KeyedMutator<T>,
	ler: (caminho: string) => Promise<T> = chamarApi<T>,
): Promise<boolean> {
	if (caminho === null) return false
	try {
		await atualizar(() => ler(caminho), { revalidate: false, throwOnError: true })
		return true
	} catch {
		return false
	}
}

export function useLeitura<T>(
	caminho: string | null,
	opcoes: OpcoesDaLeitura = {},
): Leitura<T> & {
	recarregando: boolean
	/**
	 * A leitura vai à API agora, por qualquer motivo, inclusive a releitura sozinha que não acende a barra.
	 * O dado à vista pode ser o do cache (a volta da paginação espera por ela, review da #247).
	 */
	relendo: boolean
	/**
	 * Quantas leituras desta tela voltaram sem erro, mesmo com o dado igual ao de antes (o SWR então não troca a
	 * referência de `dados`): quem precisa saber que a releitura chegou olha esta conta, não o objeto.
	 */
	leiturasBemSucedidas: number
	/**
	 * O dado à vista é o do caminho anterior (`manterAoTrocar`): o novo ainda lê. O que ele traz diz do pedido de antes,
	 * não do que está em voo (quem ecoa o filtro que a leitura aplicou usa isto: `recorteNaTela`, `creditoNaTela`).
	 */
	doCaminhoAnterior: boolean
	recarregar: () => Promise<void>
	recarregarComResultado: () => Promise<boolean>
	atualizarCache: (transformar: (dados: T | undefined) => T | undefined) => Promise<void>
} {
	const [leiturasBemSucedidas, setLeiturasBemSucedidas] = useState(0)
	const {
		data,
		error,
		isValidating,
		mutate: reler,
	} = useSWR<T, Error>(
		caminho,
		opcoes.vazioNaFalha === undefined ? chamarApi<T> : leitorComVazio(opcoes.vazioNaFalha as T),
		{
			// o SWR guarda a mesma referência quando o dado novo é igual: só a contagem diz que a releitura veio
			onSuccess: () => setLeiturasBemSucedidas(n => n + 1),
			dedupingInterval: VALIDADE_DA_LEITURA_MS,
			// O foco e o intervalo das leituras vivas são do `useReleituraSozinha`, não do SWR.
			revalidateOnFocus: false,
			// O layout já tenta de novo o perfil; as telas mostram o erro com o botão de tentar.
			shouldRetryOnError: false,
			...(opcoes.semLerAoAbrir ? { revalidateOnMount: false } : {}),
		},
	)
	const anterior = useRef<T | undefined>(undefined)
	useEffect(() => {
		if (data !== undefined) anterior.current = data
	}, [data])
	const doAnterior = opcoes.manterAoTrocar && data === undefined ? anterior.current : undefined
	useReleituraSozinha(
		caminho,
		// o dado do caminho anterior não conta: com o recorte novo em erro, a tela tem o "Tentar de novo"
		{ temDado: data !== undefined, relendo: isValidating, releSemDado: opcoes.releSemDado },
		reler,
		opcoes.intervalo,
	)
	// a marca é do caminho, não desta tela: quem só monta a mesma leitura também não acende a barra
	const sozinha = useSyncExternalStore(
		assinarReleitura,
		() => estaRelendoSozinha(caminho),
		() => false,
	)
	const recarregando = acendeABarra({
		relendo: isValidating,
		temDado: (data ?? doAnterior) !== undefined,
		sozinha,
	})
	useEffect(() => (recarregando ? comecarAtividade() : undefined), [recarregando])
	/**
	 * Relê o caminho; a promessa resolve quando o dado novo está no cache (ou a leitura falha). Quem
	 * espera por ela mantém o botão em "carregando" até a tela mostrar o resultado — o anexo da B09
	 * só fecha o modal com a linha já em revisão.
	 */
	const recarregar = useCallback(
		() => relerSemRepetir(reler, { aEscritaRele: releAposEscrita(caminho) }),
		[reler, caminho],
	)
	/** A recusa do cancelamento escolhe o aviso pelo resultado real da releitura deste caminho. */
	const recarregarComResultado = useCallback(() => relerComResultado(caminho, reler), [caminho, reler])
	/** Aplica uma escrita confirmada ao dado local, sem depender de outro GET (cancelamento da #226). */
	const atualizarCache = useCallback(
		async (transformar: (dados: T | undefined) => T | undefined) => {
			await reler(transformar, { revalidate: false })
		},
		[reler],
	)
	return {
		...estadoDoCache({ data, error, isValidating, anterior: doAnterior }),
		recarregando,
		relendo: isValidating,
		leiturasBemSucedidas,
		doCaminhoAnterior: doAnterior !== undefined,
		recarregar,
		recarregarComResultado,
		atualizarCache,
	}
}

/**
 * Relê sozinha a leitura viva (`releSozinha`): ao abrir a tela, a cada `intervaloDaReleitura` e ao
 * voltar o foco à aba. Marca o caminho como relendo sozinho (`comecarReleituraSozinha`) enquanto a releitura
 * dura, para a barra do topo não acender em nenhuma tela que o leia.
 *
 * Não é o `refreshInterval` nem o `revalidateOnFocus` do SWR: os dois passam pela deduplicação, e
 * com a validade de 60 s do cache nenhuma releitura de 30 s sairia; baixar a validade faria voltar a
 * uma tela lida ir de novo à API. E o intervalo do SWR para de vez depois de uma releitura que falha,
 * até alguém reler à mão. Aqui a releitura é a mesma do `recarregar`: fura a deduplicação, e se
 * falhar o dado lido continua na tela (`estadoDoCache`) e a próxima volta tenta de novo.
 */
function useReleituraSozinha(
	caminho: string | null,
	tela: { temDado: boolean; relendo: boolean; releSemDado?: boolean },
	reler: () => Promise<unknown>,
	proprio?: number,
): void {
	const agora = useRef({ caminho, ...tela })
	agora.current = { caminho, ...tela }
	const viva = releSozinha(caminho)
	// a troca de aba fica na mesma lista, com a mesma volta: não reinicia o intervalo
	const intervalo = caminho === null ? INTERVALO_DA_RELEITURA_MS : intervaloDaReleitura(caminho, proprio)
	useEffect(() => {
		if (!viva) return
		const tentar = (motivo: 'intervalo' | 'foco' | 'abrir') => {
			// o `reler` do SWR segue o caminho atual: a troca de aba (`?aba=`) não reinicia o intervalo
			const { caminho: chave, ...estado } = agora.current
			if (chave === null) return
			const pode = deveRelerSozinha(
				motivo,
				{
					visivel: document.visibilityState === 'visible',
					...estado,
					msDesdeAUltima: Date.now() - (ultimaReleituraSozinha.get(chave) ?? Number.NEGATIVE_INFINITY),
				},
				intervalo,
			)
			if (!pode) return
			ultimaReleituraSozinha.set(chave, Date.now())
			const terminar = comecarReleituraSozinha(chave)
			void reler()
				.catch(() => undefined)
				.finally(terminar)
		}
		tentar('abrir')
		const noIntervalo = setInterval(() => tentar('intervalo'), intervalo)
		const aoVoltar = () => tentar('foco')
		const aoMudarVisibilidade = () => {
			if (document.visibilityState === 'visible') aoVoltar()
		}
		window.addEventListener('focus', aoVoltar)
		document.addEventListener('visibilitychange', aoMudarVisibilidade)
		return () => {
			clearInterval(noIntervalo)
			window.removeEventListener('focus', aoVoltar)
			document.removeEventListener('visibilitychange', aoMudarVisibilidade)
		}
	}, [viva, intervalo, reler])
}
