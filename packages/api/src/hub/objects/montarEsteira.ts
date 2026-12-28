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
import { type ConversaDaDuda, naColunaDaDuda, nomeDaPessoa, RESPOSTAS_DA_QUALIFICACAO } from './painelDaDuda'

export const COLUNAS_DA_ESTEIRA = ['DUDA', 'TRIAGEM', 'CORRETOR', 'VISITA', 'CREDITO', 'CONTRATO'] as const
export type ColunaDaEsteira = (typeof COLUNAS_DA_ESTEIRA)[number]
export const CARTOES_DE_INICIO = 3
export const TETO_DE_CARTOES = 1000

export const MOTIVOS_DA_DUDA = ['PEDIU_PESSOA', 'FALTA_O_WHATSAPP', 'CONVERSANDO'] as const
export type MotivoDaDuda = (typeof MOTIVOS_DA_DUDA)[number]

export interface OrigemDoCartao {
	canal: string | null
	campanha: string | null
	anuncio: string | null
	/** Só para achar a campanha (task 130.6): não sai na resposta. */
	link: string | null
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
	motivo: MotivoDoCartao | MotivoDaDuda | 'ASSINOU'
	desde: Date
	parado: boolean
	quando: Date | null
	/** Os documentos que faltam; na coluna Duda, as respostas que a pessoa já deu, de seis. */
	quantidade: number | null
	etapa: string | null
	corretor: PessoaDaEquipe | null
	origem: OrigemDoCartao
	/**
	 * O "Enviar ao corretor": o lead na fila da gerente e sem negociação viva, na Triagem ou, em Corretor, com a
	 * distribuição automática. Exceção conhecida: o contrato assinado e não entregue também segura o lead, e aqui não
	 * conta; o botão pode aparecer, e o `EnviarLead` recusa.
	 */
	podeEnviar: boolean
}

/** O lead que está com um corretor pela distribuição automática: a gerente o tira dela na hora (decisão de 22/12). */
export interface LeadComADistribuicao {
	id: string
	nome: string
	responsavel: PessoaDaEquipe | null
	/** Como na A02 (`EnvioNaFilaDoGerente`). */
	envio: {
		situacao: 'AGUARDANDO'
		corretor: string
		expiraEm: Date
		distribuicao: { tentativa: number; de: number }
	}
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
	duda: ConversaDaDuda[]
	filtro: FiltroDaEsteira
	quantos: Record<ColunaDaEsteira, number>
	prazos: PrazosDaEsteira
	agora: Date
}): {
	colunas: Record<ColunaDaEsteira, ColunaMontada>
	parados: number
	/** Todos, sem o filtro nem o corte dos cartões. */
	comADistribuicao: LeadComADistribuicao[]
} {
	const { filtro, prazos, agora } = dados
	const comADistribuicao: LeadComADistribuicao[] = []
	const itens: Record<ColunaDaEsteira, Item[]> = {
		DUDA: [],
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
		const { lead, envio, responsavel } = fatos
		const naFila = ESTADOS_NA_FILA_DO_GERENTE.some(e => e === lead?.estado) && !fatos.negociacao?.viva
		const distribuicao = naFila && envio?.situacao === 'AGUARDANDO' ? envio.distribuicao : null
		if (envio && distribuicao)
			comADistribuicao.push({
				id,
				nome: nome ?? CLIENTE_SEM_NOME,
				responsavel,
				envio: {
					situacao: 'AGUARDANDO',
					corretor: envio.corretor.nome,
					expiraEm: envio.expiraEm,
					distribuicao,
				},
			})
		if (!doCanal(origem)) continue
		const posicao = classificar(fatos, prazos, agora)
		if (!posicao) continue
		const { coluna, venceEm: _venceEm, ...resto } = posicao
		// Na Triagem, `corretor` é quem recusou: não é o dono.
		const dono = resto.motivo === 'ESPERA_ACEITE' ? resto.corretor : responsavel
		if (!doCorretor(dono?.id)) continue
		const podeEnviar = naFila && (coluna === 'TRIAGEM' || (coluna === 'CORRETOR' && distribuicao !== null))
		itens[coluna].push({
			cartao: { id, nome: nome ?? CLIENTE_SEM_NOME, origem, ...resto, podeEnviar },
			// Ordem do Gabriel (28/12): do mais recente para o mais antigo, sem pôr o vencido na frente.
			venceEm: Number.POSITIVE_INFINITY,
			// Na Visita vale a distância até agora: a de amanhã antes da feita há três semanas.
			ordem:
				coluna === 'VISITA' && resto.quando
					? Math.abs(resto.quando.getTime() - agora.getTime())
					: -resto.desde.getTime(),
		})
	}

	for (const c of dados.duda) {
		const origem = { canal: 'INSTAGRAM', campanha: null, anuncio: c.anuncio, link: null }
		// a conversa não tem corretor
		if (filtro.corretor || !doCanal(origem) || !naColunaDaDuda(c, agora)) continue
		const desde = c.chamadoEm ?? c.ultimaDaPessoaEm
		itens.DUDA.push({
			cartao: {
				id: c.id,
				nome: nomeDaPessoa(c),
				motivo: c.chamadoEm
					? 'PEDIU_PESSOA'
					: c.respostas === RESPOSTAS_DA_QUALIFICACAO - 1 && !c.temTelefone
						? 'FALTA_O_WHATSAPP'
						: 'CONVERSANDO',
				desde,
				parado: false,
				quando: null,
				quantidade: c.respostas,
				etapa: null,
				corretor: null,
				origem,
				podeEnviar: false,
			},
			// quem espera uma pessoa vem primeiro, do mais antigo; depois, quem escreveu por último
			venceEm: c.chamadoEm ? c.chamadoEm.getTime() : Number.POSITIVE_INFINITY,
			ordem: -desde.getTime(),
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
	return {
		colunas,
		parados: COLUNAS_DA_ESTEIRA.reduce((n, c) => n + colunas[c].parados, 0),
		comADistribuicao,
	}
}
