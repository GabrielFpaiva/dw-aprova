'use client'

import { createContext, useContext, useMemo } from 'react'
import { mutate, useSWRConfig } from 'swr'
import { useLeitura, VALIDADE_DA_LEITURA_MS } from './api'
import { iniciais } from './formatar'

export interface Perfil {
	id: string
	nome: string
	/** `FINANCEIRO` (task 68): a raiz do Hub dele é a fila do financeiro (task 69). */
	papel: 'CORRETOR' | 'CORRESPONDENTE' | 'GERENTE' | 'FINANCEIRO'
	/** Task 118, passo 3: a gerente pode atender como corretor. Ausente na API de antes: sem o item no menu. */
	podeAtuarComoCorretor?: boolean
	/** A API leu o pedido no modo corretor (`papel` já é CORRETOR). Ausente na API de antes: fora do modo. */
	noModoCorretor?: boolean
}

export interface PerfilDoHub {
	perfil: Perfil | null
	carregando: boolean
	/** A leitura falhou (rede, API fora). Diferente de `perfil: null` por papel desconhecido. */
	erro: boolean
	iniciais: string
	recarregar: () => void
}

/** Quanto esperar antes de ler o perfil de novo após `tentativas` falhas; `null` é desistir. */
export function esperaDaNovaTentativa(tentativas: number): number | null {
	return tentativas < 2 ? 600 * (tentativas + 1) : null
}

/**
 * A decisão do layout de `(protegido)`: quanto esperar para ler o perfil de novo, ou `null` para não ler.
 * A conta desativada não é falha passageira (C-C10): com o Hub já indo ao aviso (`indoAoAviso`, a trava do
 * `chamarApi`), tentar de novo só gravaria outro `acesso_negado` (task 106.9).
 */
export function esperaDoPerfil({
	erro,
	indoAoAviso,
	tentativas,
}: {
	erro: boolean
	indoAoAviso: boolean
	tentativas: number
}): number | null {
	if (!erro || indoAoAviso) return null
	return esperaDaNovaTentativa(tentativas)
}

/**
 * O perfil lido uma vez pelo layout `(protegido)`. Sem ele, cada tela lia `/equipe/me` de novo a
 * cada navegação e segurava a tela em branco até a resposta.
 */
export const PerfilDoHubContext = createContext<PerfilDoHub | null>(null)

/**
 * O perfil com o papel de hoje. Task 59: a API de antes da 0048 ainda diz `DONO` — a Vercel pode subir
 * o site antes de o Render subir a API, e o Gerente não pode cair no "sem permissão" nessa janela.
 * Sai na PR seguinte, com os apelidos `/hub/dono/*` da API.
 */
export function comPapelVigente(lido: Omit<Perfil, 'papel'> & { papel: Perfil['papel'] | 'DONO' }): Perfil {
	return lido.papel === 'DONO' ? { ...lido, papel: 'GERENTE' } : (lido as Perfil)
}

/** Quando o login leu o perfil que está no cache (`guardarPerfilDoLogin`), ou `null`. */
let lidoNoLoginEm: number | null = null

export function perfilLidoNoLoginEm(): number | null {
	return lidoNoLoginEm
}

/**
 * O login lê `/equipe/me` logo depois da senha (D-15, `lib/auth/login.ts`), e o layout do Hub leria o mesmo
 * perfil logo em seguida. Com o rumo `liberado`, o login guarda aqui o que leu: o perfil vai ao cache das
 * leituras, e o layout não lê de novo ao abrir (`usaOPerfilDoLogin`). Desde 604d1d77 o Hub lia o perfil duas
 * vezes ao entrar. `null` desfaz a marca e tira o perfil do cache: o login que não guardou não deixa o perfil de
 * outro login valendo, nem na tela enquanto o Hub lê o de agora.
 */
export async function guardarPerfilDoLogin(lido: { perfil: unknown } | null): Promise<void> {
	lidoNoLoginEm = null
	await mutate(CAMINHO_DO_PERFIL, lido?.perfil, { revalidate: false })
	if (lido !== null) lidoNoLoginEm = Date.now()
}

const CAMINHO_DO_PERFIL = '/equipe/me'

/**
 * O layout dispensa a leitura ao abrir: o perfil no cache é o que o login leu há menos de
 * `VALIDADE_DA_LEITURA_MS`, o mesmo prazo em que a leitura feita pelo próprio layout não iria à API de novo.
 * A marca do login é só do perfil: outro caminho lê ao abrir como sempre.
 */
export function usaOPerfilDoLogin({
	caminho,
	lidoNoLoginEm: lidoEm,
	temDado,
	agora,
}: {
	caminho: string
	lidoNoLoginEm: number | null
	temDado: boolean
	agora: number
}): boolean {
	return (
		caminho === CAMINHO_DO_PERFIL && temDado && lidoEm !== null && agora - lidoEm < VALIDADE_DA_LEITURA_MS
	)
}

/** Lê `GET /equipe/me`; `null` não lê nada. Quem chama é o layout — as telas usam `usePerfil`. */
export function useLeituraDoPerfil(caminho: string | null = '/equipe/me'): PerfilDoHub {
	const { cache } = useSWRConfig()
	const semLerAoAbrir =
		caminho !== null &&
		usaOPerfilDoLogin({
			caminho,
			lidoNoLoginEm,
			temDado: cache.get(caminho)?.data !== undefined,
			agora: Date.now(),
		})
	const leitura = useLeitura<Perfil>(caminho, { semLerAoAbrir })
	const dados = leitura.estado === 'pronta' ? leitura.dados : null
	// Memorizado: o perfil é dependência de efeito nas telas, e um objeto novo a cada render as relançaria.
	const perfil = useMemo(() => (dados ? comPapelVigente(dados) : null), [dados])
	return {
		perfil,
		carregando: leitura.estado === 'carregando',
		erro: leitura.estado === 'erro',
		iniciais: leitura.estado === 'pronta' ? iniciais(leitura.dados.nome) : '',
		recarregar: leitura.recarregar,
	}
}

/** Quem está no Hub (`GET /equipe/me`) e as iniciais da navbar. Fora do layout, lê por conta própria. */
export function usePerfil(): PerfilDoHub {
	const doLayout = useContext(PerfilDoHubContext)
	const proprio = useLeituraDoPerfil(doLayout ? null : '/equipe/me')
	return doLayout ?? proprio
}
