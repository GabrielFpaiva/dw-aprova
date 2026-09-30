import {
	ETAPA_BANCARIA,
	type EtapaBancaria,
	SITUACAO_NEGOCIACAO,
	type SituacaoNegociacao,
} from '@/components/hub/etapas'
import type { TomSelo } from '@/components/hub/Selo'
import type { Perfil } from './perfil'

/**
 * G01 · Busca global da navbar. A API (`GET /hub/busca?q=`) já devolve só o recorte de quem busca: o
 * corretor, a carteira dele; o correspondente, os processos atribuídos a ele; o Gerente, tudo. Aqui a
 * tela agrupa, escreve cada linha e decide o destino de cada papel.
 */

type Papel = Perfil['papel']

type EtapaDaNegociacao =
	| 'INICIADA'
	| 'FINANCIAMENTO_EM_ANDAMENTO'
	| 'CONTRATO_ASSINADO'
	| 'IMOVEL_ENTREGUE'
	| 'CANCELADA'

interface Grupo<T> {
	itens: T[]
	temMais: boolean
}

/** A resposta de `GET /hub/busca`. O CPF já vem mascarado: a API nunca devolve o inteiro. */
export interface BuscaGlobalLida {
	clientes: Grupo<{ id: string; nome: string; cpf: string; unidade: string | null; corretor: string | null }>
	negociacoes: Grupo<{
		id: string
		clienteId: string
		cliente: string
		cpf: string
		unidade: string
		etapa: EtapaDaNegociacao
		corretor: string
	}>
	processos: Grupo<{
		id: string
		negociacaoId: string
		cliente: string
		cpf: string
		unidade: string
		etapa: Exclude<EtapaBancaria, 'AGUARDANDO_TROCA'>
	}>
}

/** A navbar só busca a partir de dois caracteres; o CPF, a partir de três dígitos (na API). */
export const MINIMO_DA_BUSCA = 2

export function deveBuscar(termo: string): boolean {
	return termo.trim().length >= MINIMO_DA_BUSCA
}

export function caminhoDaBusca(termo: string): string {
	return `/hub/busca?${new URLSearchParams({ q: termo.trim() })}`
}

export type TipoDoResultado = 'cliente' | 'negociacao' | 'processo'

export interface ItemDaBusca {
	/** Única na lista inteira: é o `id` da opção no listbox. */
	chave: string
	tipo: TipoDoResultado
	titulo: string
	detalhe: string
	/** O selo da linha, com o rótulo e o tom das listas (`etapas.ts`), nunca o enum cru. */
	etapa: { rotulo: string; tom: TomSelo } | null
	href: string
}

export interface GrupoDaBusca {
	id: 'clientes' | 'negociacoes' | 'processos'
	titulo: string
	itens: ItemDaBusca[]
	temMais: boolean
}

/** Cada papel só vê os grupos que as telas dele abrem (as rotas e o `ExigePapel` de cada uma). */
const GRUPOS_DO_PAPEL: Record<Papel, GrupoDaBusca['id'][]> = {
	CORRETOR: ['clientes', 'negociacoes'],
	CORRESPONDENTE: ['processos'],
	GERENTE: ['clientes', 'negociacoes', 'processos'],
	/** Nenhum: a busca da API não abre para o financeiro, e a navbar não a mostra a ele (task 69). */
	FINANCEIRO: [],
}

const SITUACAO_DA_ETAPA: Record<EtapaDaNegociacao, SituacaoNegociacao> = {
	INICIADA: 'INICIADA',
	FINANCIAMENTO_EM_ANDAMENTO: 'FINANCIAMENTO',
	CONTRATO_ASSINADO: 'CONTRATO_ASSINADO',
	IMOVEL_ENTREGUE: 'ENTREGUE',
	CANCELADA: 'CANCELADA',
}

const juntar = (...partes: (string | null | undefined)[]) => partes.filter(Boolean).join(' · ')

/**
 * Os grupos que a lista mostra, na ordem do pen (G01: Clientes antes do resto), sem os vazios. O
 * destino é o de cada papel: o processo abre a C02 para o correspondente, e para o Gerente a negociação,
 * onde ele vê o financiamento (a C02 é só do correspondente, `financiamentos/[id]/page.tsx`).
 */
export function gruposDaBusca(papel: Papel, resultado: BuscaGlobalLida): GrupoDaBusca[] {
	// o corretor só vê a própria carteira: o nome dele em cada linha não diz nada
	const corretor = (nome: string | null) => (papel === 'CORRETOR' ? null : nome)
	const todos: GrupoDaBusca[] = [
		{
			id: 'clientes',
			titulo: 'Clientes',
			temMais: resultado.clientes.temMais,
			itens: resultado.clientes.itens.map(c => ({
				chave: `cliente-${c.id}`,
				tipo: 'cliente',
				titulo: c.nome,
				detalhe: juntar(`CPF ${c.cpf}`, c.unidade, corretor(c.corretor)),
				etapa: null,
				href: `/dwhub/clientes/${c.id}`,
			})),
		},
		{
			id: 'negociacoes',
			titulo: 'Negociações',
			temMais: resultado.negociacoes.temMais,
			itens: resultado.negociacoes.itens.map(n => ({
				chave: `negociacao-${n.id}`,
				tipo: 'negociacao',
				titulo: n.cliente,
				detalhe: juntar(n.unidade, `CPF ${n.cpf}`, corretor(n.corretor)),
				etapa: SITUACAO_NEGOCIACAO[SITUACAO_DA_ETAPA[n.etapa]] ?? null,
				href: `/dwhub/negociacoes/${n.id}`,
			})),
		},
		{
			id: 'processos',
			titulo: 'Processos',
			temMais: resultado.processos.temMais,
			itens: resultado.processos.itens.map(p => ({
				chave: `processo-${p.id}`,
				tipo: 'processo',
				titulo: p.cliente,
				detalhe: juntar(p.unidade, `CPF ${p.cpf}`),
				etapa: ETAPA_BANCARIA[p.etapa] ?? null,
				href:
					papel === 'CORRESPONDENTE'
						? `/dwhub/financiamentos/${p.id}`
						: `/dwhub/negociacoes/${p.negociacaoId}`,
			})),
		},
	]
	const doPapel = GRUPOS_DO_PAPEL[papel]
	return todos.filter(g => doPapel.includes(g.id) && g.itens.length > 0)
}

/**
 * Para onde as setas levam o destaque, em volta; -1 é nenhum. Home e End ficam com o campo (o cursor
 * no texto), como no combobox editável da WAI-ARIA.
 */
export function moverDestaque(atual: number, total: number, tecla: 'ArrowDown' | 'ArrowUp'): number {
	if (total === 0) return -1
	if (tecla === 'ArrowDown') return atual < 0 || atual >= total - 1 ? 0 : atual + 1
	return atual <= 0 ? total - 1 : atual - 1
}

export type EstadoDaBusca<T> =
	| { estado: 'ocioso' }
	| { estado: 'buscando'; termo: string }
	| { estado: 'pronto'; termo: string; resultado: T }
	| { estado: 'erro'; termo: string }

export interface OpcoesDaBusca {
	/** Quanto esperar a pessoa parar de digitar. */
	espera?: number
	agendar?: (fn: () => void, ms: number) => unknown
	desagendar?: (id: unknown) => void
}

export const ESPERA_DA_BUSCA_MS = 250

/**
 * A busca com espera e sem corrida (revisar-pr, "Resposta velha sobrescreve a nova"): toda edição
 * cancela a espera e a busca em voo, inclusive quando o termo fica curto demais; a resposta de uma
 * busca cancelada não chega ao estado, nem como erro; e redigitar o mesmo termo busca de novo.
 */
export function criarBuscaSemCorrida<T>(
	buscar: (termo: string, sinal: AbortSignal) => Promise<T>,
	aoMudar: (estado: EstadoDaBusca<T>) => void,
	{
		espera = ESPERA_DA_BUSCA_MS,
		agendar = (fn, ms) => setTimeout(fn, ms),
		desagendar = id => clearTimeout(id as ReturnType<typeof setTimeout>),
	}: OpcoesDaBusca = {},
) {
	let agendada: unknown = null
	let emVoo: AbortController | null = null
	let ultimo = ''

	function parar() {
		if (agendada !== null) desagendar(agendada)
		agendada = null
		emVoo?.abort()
		emVoo = null
	}

	function ir(termo: string) {
		agendada = null
		const controle = new AbortController()
		emVoo = controle
		buscar(termo, controle.signal).then(
			resultado => {
				if (controle.signal.aborted) return
				emVoo = null
				aoMudar({ estado: 'pronto', termo, resultado })
			},
			() => {
				if (controle.signal.aborted) return
				emVoo = null
				aoMudar({ estado: 'erro', termo })
			},
		)
	}

	return {
		digitar(valor: string) {
			parar()
			const termo = valor.trim()
			ultimo = termo
			if (!deveBuscar(termo)) {
				aoMudar({ estado: 'ocioso' })
				return
			}
			aoMudar({ estado: 'buscando', termo })
			agendada = agendar(() => ir(termo), espera)
		},
		/** O "Tentar de novo" do erro: o mesmo termo, sem esperar. */
		repetir() {
			if (!deveBuscar(ultimo)) return
			parar()
			aoMudar({ estado: 'buscando', termo: ultimo })
			ir(ultimo)
		},
		encerrar: parar,
	}
}
