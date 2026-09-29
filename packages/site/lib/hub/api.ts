'use client'

import { useCallback, useEffect } from 'react'
import useSWR, { mutate } from 'swr'
import { obterClienteAuth } from '../auth'
import { comecarAtividade } from './atividade'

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

export async function chamarApi<T>(
	caminho: string,
	init: { metodo?: 'GET' | 'POST' | 'PATCH' | 'PUT'; corpo?: unknown } = {},
): Promise<T> {
	const base = process.env.NEXT_PUBLIC_API_URL
	if (!base) throw new Error('NEXT_PUBLIC_API_URL não configurada')
	const { data } = await obterClienteAuth().auth.getSession()
	const token = data.session?.access_token
	if (!token) throw new ErroDaApi(401, 'NAO_AUTENTICADO')

	const resposta = await fetch(`${base}${caminho}`, {
		method: init.metodo ?? 'GET',
		headers: {
			Authorization: `Bearer ${token}`,
			...(init.corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
		},
		body: init.corpo === undefined ? undefined : JSON.stringify(init.corpo),
	})
	const texto = await resposta.text()
	const corpo = texto ? JSON.parse(texto, reviverDatas) : null
	if (!resposta.ok) throw new ErroDaApi(resposta.status, codigoDoErro(corpo), detalhesDoErro(corpo))
	if (invalidaOCache(init.metodo)) void mutate(releAposEscrita)
	return corpo as T
}

/**
 * Uma escrita que deu certo pode mudar qualquer tela já lida (a etapa aparece no detalhe, na lista
 * e na visão geral), e mapear cada ação às leituras que ela afeta seria frágil. Então toda escrita
 * invalida o cache inteiro: as telas abertas releem por trás, as outras releem ao abrir.
 */
export function invalidaOCache(metodo: 'GET' | 'POST' | 'PATCH' | 'PUT' | undefined): boolean {
	return metodo !== undefined && metodo !== 'GET'
}

/**
 * Menos o perfil (`/equipe/me`): nenhuma ação do Hub muda quem está logado, e uma falha ao relê-lo
 * fazia o `ExigePapel` desmontar a tela no meio da ação (auditoria de 29/09).
 */
export function releAposEscrita(chave: unknown): boolean {
	return chave !== '/equipe/me'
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
	const { data } = await obterClienteAuth().auth.getSession()
	const token = data.session?.access_token
	if (!token) throw new ErroDaApi(401, 'NAO_AUTENTICADO')

	const resposta = await fetch(`${base}${caminho}`, {
		...init,
		headers: { ...init.headers, Authorization: `Bearer ${token}` },
	})
	if (!resposta.ok) {
		throw new ErroDaApi(resposta.status, codigoDoErro(await resposta.json().catch(() => null)))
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
 * O estado da leitura a partir do cache (SWR). Dado no cache aparece na hora, mesmo relendo por
 * trás, e continua na tela se a releitura falhar: depois de uma ação que deu certo, trocar a tela
 * pelo erro fazia a pessoa achar que a ação tinha falhado (auditoria de 29/09). Sem dado, o erro
 * vale enquanto não há nova tentativa em curso: durante ela, a tela volta a carregar — a releitura
 * do perfil no layout espera a resposta em vez de sair com o erro antigo.
 *
 * O cache é por caminho: caminho novo (outro empreendimento na troca de unidade da B08) não herda o
 * dado do anterior, para ninguém escolher a unidade de A com B selecionado.
 */
export function estadoDoCache<T>(cache: {
	data: T | undefined
	error: Error | undefined
	isValidating: boolean
}): Leitura<T> {
	if (cache.data !== undefined) return { estado: 'pronta', dados: cache.data }
	if (cache.error && !cache.isValidating) return { estado: 'erro', erro: cache.error }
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
 * recarrega a página (`lib/auth/sair.ts`).
 */
export interface OpcoesDaLeitura {
	/**
	 * A mesma lista recortada de outro jeito (aba, filtro, busca: B02, B10, A03, A15…): trocar de
	 * caminho mantém o dado anterior na tela até o novo chegar (`keepPreviousData`). Sem isso, cada
	 * clique numa aba voltava a tela inteira ao esqueleto e desmontava a busca no meio da digitação.
	 * Não serve para caminho de outra coisa (outro empreendimento na troca de unidade da B08).
	 */
	manterAoTrocar?: boolean
}

export function useLeitura<T>(
	caminho: string | null,
	opcoes: OpcoesDaLeitura = {},
): Leitura<T> & { recarregando: boolean; recarregar: () => Promise<void> } {
	const {
		data,
		error,
		isValidating,
		mutate: reler,
	} = useSWR<T, Error>(caminho, chamarApi<T>, {
		dedupingInterval: VALIDADE_DA_LEITURA_MS,
		revalidateOnFocus: false,
		// O layout já tenta de novo o perfil; as telas mostram o erro com o botão de tentar.
		shouldRetryOnError: false,
		keepPreviousData: opcoes.manterAoTrocar ?? false,
	})
	/** Relendo com o dado anterior à vista: sem esqueleto, quem avisa é a barra do topo. */
	const recarregando = isValidating && data !== undefined
	useEffect(() => (recarregando ? comecarAtividade() : undefined), [recarregando])
	/**
	 * Relê o caminho; a promessa resolve quando o dado novo está no cache (ou a leitura falha). Quem
	 * espera por ela mantém o botão em "carregando" até a tela mostrar o resultado — o anexo da B09
	 * só fecha o modal com a linha já em revisão.
	 */
	const recarregar = useCallback(async () => {
		await reler().catch(() => undefined)
	}, [reler])
	return { ...estadoDoCache({ data, error, isValidating }), recarregando, recarregar }
}
