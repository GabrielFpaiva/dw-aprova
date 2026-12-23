/**
 * O quadro da esteira: conta, filtra, ordena e corta (spec
 * `2026-12-22-task-130-1-esteira-no-computador-design.md`, "Totais, filtro e ordem").
 */
import { ESTADOS_NA_FILA_DO_GERENTE } from '@lead/enums'
import { CLIENTE_SEM_NOME } from '@shared/notificacao/textos'
import {
	classificar,
	type FatosDaPessoa,
	type MotivoDoCartao,
	type PessoaDaEquipe,
	type PrazosDaEsteira,
} from './etapaDaEsteira'

export const COLUNAS_DA_ESTEIRA = ['TRIAGEM', 'CORRETOR', 'VISITA', 'CREDITO', 'CONTRATO'] as const
export type ColunaDaEsteira = (typeof COLUNAS_DA_ESTEIRA)[number]
export const CARTOES_DE_INICIO = 3
export const TETO_DE_CARTOES = 1000

export interface OrigemDoCartao {
	canal: string | null
	campanha: string | null
	anuncio: string | null
}

export interface PessoaLida {
	id: string
	nome: string | null
	origem: OrigemDoCartao
	fatos: FatosDaPessoa
}

export interface ContratoLido {
	id: string
	nome: string | null
	origem: OrigemDoCartao
	vendedor: PessoaDaEquipe
	assinadoEm: Date
}

export interface CartaoDaEsteira {
	id: string
	nome: string
	motivo: MotivoDoCartao | 'ASSINOU'
	desde: Date
	parado: boolean
	quando: Date | null
	quantidade: number | null
	etapa: string | null
	corretor: PessoaDaEquipe | null
	origem: OrigemDoCartao
	/** O "Enviar ao corretor": a régua do `EnviarLead`. */
	podeEnviar: boolean
}

export interface ColunaMontada {
	agora: number
	parados: number
	cartoes: CartaoDaEsteira[]
}

export interface FiltroDaEsteira {
	corretor?: string
	/** O canal, ou `SEM_ORIGEM`. */
	canal?: string
}

/** O cartão e a chave da ordem: menor vem primeiro, depois do vencimento. */
interface Item {
	cartao: CartaoDaEsteira
	venceEm: number
	ordem: number
}

export function montarEsteira(dados: {
	pessoas: PessoaLida[]
	contratos: ContratoLido[]
	filtro: FiltroDaEsteira
	quantos: Record<ColunaDaEsteira, number>
	prazos: PrazosDaEsteira
	agora: Date
}): { colunas: Record<ColunaDaEsteira, ColunaMontada>; parados: number } {
	const { filtro, prazos, agora } = dados
	const itens: Record<ColunaDaEsteira, Item[]> = {
		TRIAGEM: [],
		CORRETOR: [],
		VISITA: [],
		CREDITO: [],
		CONTRATO: [],
	}
	const doCanal = ({ canal }: OrigemDoCartao) =>
		!filtro.canal || (filtro.canal === 'SEM_ORIGEM' ? canal === null : canal === filtro.canal)
	const doCorretor = (id: string | undefined) => !filtro.corretor || id === filtro.corretor

	for (const { id, nome, origem, fatos } of dados.pessoas) {
		if (!doCanal(origem)) continue
		const posicao = classificar(fatos, prazos, agora)
		if (!posicao) continue
		const { coluna, venceEm, ...resto } = posicao
		// Na Triagem, `corretor` é quem recusou: não é o dono.
		const dono = resto.motivo === 'ESPERA_ACEITE' ? resto.corretor : fatos.responsavel
		if (!doCorretor(dono?.id)) continue
		const estado = fatos.lead?.estado
		const podeEnviar =
			coluna === 'TRIAGEM' && ESTADOS_NA_FILA_DO_GERENTE.some(e => e === estado) && !fatos.negociacao?.viva
		itens[coluna].push({
			cartao: { id, nome: nome ?? CLIENTE_SEM_NOME, origem, ...resto, podeEnviar },
			venceEm: resto.parado && venceEm ? venceEm.getTime() : Number.POSITIVE_INFINITY,
			// Na Visita vale a distância até agora: a de amanhã antes da feita há três semanas.
			ordem:
				coluna === 'VISITA' && resto.quando
					? Math.abs(resto.quando.getTime() - agora.getTime())
					: resto.desde.getTime(),
		})
	}

	for (const { id, nome, origem, vendedor, assinadoEm } of dados.contratos) {
		if (!doCanal(origem) || !doCorretor(vendedor.id)) continue
		itens.CONTRATO.push({
			cartao: {
				id,
				nome: nome ?? CLIENTE_SEM_NOME,
				motivo: 'ASSINOU',
				desde: assinadoEm,
				parado: false,
				quando: null,
				quantidade: null,
				etapa: null,
				corretor: vendedor,
				origem,
				podeEnviar: false,
			},
			venceEm: Number.POSITIVE_INFINITY,
			ordem: -assinadoEm.getTime(),
		})
	}

	const montar = (coluna: ColunaDaEsteira): ColunaMontada => {
		const todos = itens[coluna].sort(
			(a, b) =>
				// `||` e não soma: Infinity - Infinity é NaN e cai no critério seguinte.
				a.venceEm - b.venceEm || a.ordem - b.ordem || a.cartao.id.localeCompare(b.cartao.id),
		)
		return {
			agora: todos.length,
			parados: todos.filter(i => i.cartao.parado).length,
			cartoes: todos.slice(0, Math.min(dados.quantos[coluna], TETO_DE_CARTOES)).map(i => i.cartao),
		}
	}
	const colunas = Object.fromEntries(COLUNAS_DA_ESTEIRA.map(c => [c, montar(c)])) as Record<
		ColunaDaEsteira,
		ColunaMontada
	>
	return { colunas, parados: COLUNAS_DA_ESTEIRA.reduce((n, c) => n + colunas[c].parados, 0) }
}
