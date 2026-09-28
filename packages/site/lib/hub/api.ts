'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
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
	return corpo as T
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

/**
 * O estado enquanto a leitura refaz. O mesmo caminho (o `recarregar` depois de uma ação) mantém o
 * dado na tela até o novo chegar; caminho novo, não — o dado anterior é de outra coisa (outro
 * empreendimento na troca de unidade da B08), e mostrá-lo deixaria escolher o que não vale mais.
 *
 * A exceção é `manterAoTrocar`: a mesma lista com outra aba, filtro ou busca (B02, B10, A03, A15…).
 * Ali o dado anterior é da mesma coisa, só recortado de outro jeito, e voltar ao esqueleto piscava a
 * tela inteira a cada clique numa aba — e desmontava a busca no meio da digitação.
 */
export function estadoAoLer<T>(
	anterior: Leitura<T>,
	mesmoCaminho: boolean,
	manterAoTrocar = false,
): Leitura<T> {
	return (mesmoCaminho || manterAoTrocar) && anterior.estado === 'pronta'
		? anterior
		: { estado: 'carregando' }
}

export interface OpcoesDaLeitura {
	/** Trocar de caminho mantém o dado anterior na tela até o novo chegar (aba, filtro, busca). */
	manterAoTrocar?: boolean
}

/**
 * Lê uma rota do Hub e devolve o estado da leitura, com `recarregar` para depois de uma ação.
 * Caminho `null` não lê nada e fica em `carregando` — a leitura que só existe com um diálogo aberto
 * (as unidades da troca, na B08).
 *
 * - `recarregando`: há uma leitura em voo com o dado anterior ainda na tela. Enquanto isso, a barra
 *   do topo (`atividade.ts`) aparece.
 * - `recarregar()` devolve uma promessa que resolve quando o dado novo chega (ou a leitura falha):
 *   quem espera por ela mantém o botão em "carregando" até a tela mostrar o resultado, em vez de
 *   soltar o botão e deixar o valor antigo piscar (o interruptor da C06).
 */
export function useLeitura<T>(
	caminho: string | null,
	opcoes: OpcoesDaLeitura = {},
): Leitura<T> & { recarregando: boolean; recarregar: () => Promise<void> } {
	const [leitura, setLeitura] = useState<Leitura<T>>({ estado: 'carregando' })
	const [recarregando, setRecarregando] = useState(false)
	const [versao, setVersao] = useState(0)
	const ultimoCaminho = useRef(caminho)
	const esperando = useRef<(() => void)[]>([])
	/** A leitura desta renderização, para o efeito decidir sem side effect dentro do `setLeitura`. */
	const atual = useRef(leitura)
	atual.current = leitura
	const manterAoTrocar = opcoes.manterAoTrocar ?? false

	// biome-ignore lint/correctness/useExhaustiveDependencies: `versao` é o gatilho do `recarregar` — mudar ela é o que refaz a leitura
	useEffect(() => {
		let cancelado = false
		const mesmoCaminho = ultimoCaminho.current === caminho
		ultimoCaminho.current = caminho
		const soltar = () => {
			for (const resolver of esperando.current.splice(0)) resolver()
		}
		if (caminho === null) {
			setLeitura({ estado: 'carregando' })
			soltar()
			return
		}
		const proximo = estadoAoLer(atual.current, mesmoCaminho, manterAoTrocar)
		setLeitura(proximo)
		// com o dado anterior na tela, não há esqueleto: quem avisa que está lendo é a barra do topo
		const terminarAtividade = proximo.estado === 'pronta' ? comecarAtividade() : null
		setRecarregando(true)
		const fim = () => {
			terminarAtividade?.()
			if (cancelado) return
			setRecarregando(false)
			soltar()
		}
		chamarApi<T>(caminho)
			.then(dados => !cancelado && setLeitura({ estado: 'pronta', dados }))
			.catch(erro => !cancelado && setLeitura({ estado: 'erro', erro }))
			.finally(fim)
		return () => {
			cancelado = true
			terminarAtividade?.()
		}
	}, [caminho, versao])

	const recarregar = useCallback(
		() =>
			new Promise<void>(resolver => {
				esperando.current.push(resolver)
				setVersao(v => v + 1)
			}),
		[],
	)
	return { ...leitura, recarregando: recarregando && leitura.estado === 'pronta', recarregar }
}
