import { ALERTAS } from './alertas'
import { INTERVALO_DA_RELEITURA_MS, INTERVALO_DAS_LISTAS_DE_CHEGADA_MS } from './api'
import { type ConsultaDaUrl, comTodos, lerFiltro } from './filtrosNaUrl'
import type { Perfil } from './perfil'

/**
 * A central de notificações (G02, task 23) e o sino da navbar. Spec
 * `docs/superpowers/specs/2026-10-09-task-23-central-de-notificacoes-design.md`.
 */

/** Um item de `GET /notificacoes` (`ListarNotificacoesOutputSchema`, na API). */
export interface NotificacaoDaCentral {
	id: string
	tipo: string
	titulo: string
	descricao: string
	entidade: string
	entidadeId: string
	clienteId: string | null
	lida: boolean
	criadaEm: Date
}

/** O que `GET /notificacoes` devolve. A contagem ignora o filtro de propósito: as abas mostram o total de cada uma. */
export interface LeituraDaCentral {
	itens: NotificacaoDaCentral[]
	contagem: {
		total: number
		naoLidas: number
		porTipo: Record<string, number>
		/** Falta na API de antes dos filtros de 20/10: o site novo pode subir antes dela. */
		naoLidasPorTipo?: Record<string, number>
	}
	limite: number
	offset: number
}

type Papel = Perfil['papel']
type Alvo = Pick<NotificacaoDaCentral, 'tipo' | 'entidade' | 'entidadeId' | 'clienteId'>

const corretorOuGerente = (papel: Papel) => papel === 'CORRETOR' || papel === 'GERENTE'

/** O cliente do aviso, para quem abre cliente (corretor e Gerente). */
function doCliente(clienteId: string | null, papel: Papel): string | null {
	return clienteId && corretorOuGerente(papel) ? `/dwhub/clientes/${clienteId}` : null
}

/**
 * Para onde o clique no aviso leva quem o recebeu; `null` é aviso sem tela para o papel, que só se marca
 * como lido. É a cópia do site do `caminhoNoHub` da API (site e API sobem separados), e mais completa: o
 * e-mail manda interesse, solicitação e pedido do titular para `/dwhub`, e aqui cada um vai à tela que
 * existe. O `notificacoes.test.ts` cruza cada destino com `app/dwhub` e com o `ExigePapel` da página.
 */
export function destinoDaNotificacao(alvo: Alvo, papel: Papel): string | null {
	const { entidade, entidadeId, clienteId } = alvo
	switch (entidade) {
		case 'negociacao':
			return corretorOuGerente(papel) ? `/dwhub/negociacoes/${entidadeId}` : null
		case 'cliente':
			// a correção e o documento pedido são tarefa do corretor na B09, que é só dele
			if (papel === 'CORRETOR' && alvo.tipo === 'PENDENCIA_DO_CORRESPONDENTE')
				return `/dwhub/clientes/${entidadeId}/documentos`
			return doCliente(entidadeId, papel)
		case 'processo_caixa':
			return papel === 'CORRESPONDENTE' ? `/dwhub/financiamentos/${entidadeId}` : doCliente(clienteId, papel)
		case 'documento':
			if (papel === 'CORRESPONDENTE') return `/dwhub/documentos/${entidadeId}`
			if (papel === 'CORRETOR' && clienteId) return `/dwhub/clientes/${clienteId}/documentos`
			// a Gerente dona da carteira (task 118): a lista de documentos é só do corretor; a ficha abre para ela
			return papel === 'GERENTE' && clienteId ? `/dwhub/clientes/${clienteId}` : null
		// o envio do Gerente (task 63): o "Aceitar" é o primeiro bloco da B02; a fila da Gerente é a Lista. No celular, o
		// aviso do envio abre a folha daquele lead (task 130.7); a Lista não tem folha
		case 'lead':
			if (papel === 'GERENTE') return '/dwhub/leads/lista'
			if (papel !== 'CORRETOR') return null
			return alvo.tipo === 'LEAD_ENVIADO' ? `/dwhub/leads?lead=${entidadeId}` : '/dwhub/leads'
		case 'follow_up':
			return corretorOuGerente(papel) ? '/dwhub/follow-ups' : null
		// quem recebeu a carteira ou os processos de outra pessoa (task 98): a lista dele
		case 'usuario':
			// a pausa da distribuição automática (21/12): leva à lista de leads, onde o envio chega
			if (alvo.tipo === 'DISTRIBUICAO_PAUSADA') return corretorOuGerente(papel) ? '/dwhub/leads' : null
			if (papel === 'CORRETOR') return '/dwhub/clientes'
			return papel === 'CORRESPONDENTE' ? '/dwhub/financiamentos' : null
		// a pessoa que espera no Direct (task 130.5): a aba é só da Gerente
		case 'conversa':
			return papel === 'GERENTE' ? '/dwhub/leads/duda' : null
		case 'interesse':
			return papel === 'CORRETOR' ? '/dwhub/interesses' : doCliente(clienteId, papel)
		// o Gerente decide a solicitação na visão geral dele (`decidirSolicitacao`)
		case 'solicitacao':
			return papel === 'GERENTE' ? '/dwhub' : null
		case 'pedido_titular':
			return papel === 'GERENTE' ? `/dwhub/pedidos-do-titular/${entidadeId}` : null
		case 'financeiro':
			return papel === 'GERENTE' || papel === 'FINANCEIRO' ? '/dwhub/financeiro' : null
		default:
			return doCliente(clienteId, papel)
	}
}

export type AbaDaCentral = 'nao-lidas' | 'todas'

export function abasDaCentral(contagem: { total: number; naoLidas: number }) {
	return [
		{ id: 'nao-lidas' as const, rotulo: 'Não lidas', contagem: contagem.naoLidas },
		{ id: 'todas' as const, rotulo: 'Todas', contagem: contagem.total },
	]
}

/** Quantos a central lê de início, e quantos o "Ver mais" soma. */
export const LIMITE_DA_CENTRAL = 50
/** O `limite` máximo que a API aceita numa leitura (`PaginaSchema`). */
export const MAXIMO_DA_CENTRAL = 200

/**
 * O caminho da leitura. `tipos` é a interseção dos filtros: sem filtro (`null`) ou vazia, a leitura não leva
 * `tipos`, porque `tipos=` vazio seria a caixa inteira na API. A interseção vazia lê só pela contagem, e a tela
 * mostra a lista vazia (filtros de 20/10, decisão 3).
 */
export function caminhoDaCentral(
	aba: AbaDaCentral,
	limite: number,
	tipos: readonly string[] | null = null,
): string {
	const base =
		aba === 'nao-lidas' ? `/notificacoes?naoLidas=true&limite=${limite}` : `/notificacoes?limite=${limite}`
	return tipos?.length ? `${base}&tipos=${tipos.join(',')}` : base
}

/** O limite do próximo "Ver mais"; `null` quando a aba já cabe inteira ou chegou ao máximo da API. */
export function proximoLimite({ limite, naAba }: { limite: number; naAba: number }): number | null {
	if (naAba <= limite || limite >= MAXIMO_DA_CENTRAL) return null
	return Math.min(limite + LIMITE_DA_CENTRAL, MAXIMO_DA_CENTRAL)
}

/** O que o sino lê: só a contagem, e um item, o mínimo que a API devolve. */
export const CAMINHO_DO_SINO = '/notificacoes?naoLidas=true&limite=1'

/**
 * A volta do sino. O corretor relê como a B02: o lead que o Gerente envia tem 5 minutos para o aceite, e
 * 30 s comeriam 10% do prazo. Os outros papéis não recebem aviso com prazo em minutos.
 */
export function intervaloDoSino(papel: Papel): number {
	return papel === 'CORRETOR' ? INTERVALO_DAS_LISTAS_DE_CHEGADA_MS : INTERVALO_DA_RELEITURA_MS
}

/** O marcador do sino e o nome dele para o leitor de tela; sem contagem (lendo, ou a leitura falhou), apagado. */
export function marcadorDoSino(naoLidas: number | undefined): { aceso: boolean; rotulo: string } {
	if (!naoLidas) return { aceso: false, rotulo: 'Notificações' }
	return { aceso: true, rotulo: `Notificações, ${naoLidas} ${naoLidas === 1 ? 'não lida' : 'não lidas'}` }
}

/**
 * Espelho de `TIPOS_NOTIFICACAO` (api, `shared/db/drizzle/schema/notificacao.ts`). O teste cruza com o enum:
 * tipo novo sem assunto ou sem "quem age" quebra o teste, em vez de sumir do filtro (spec de 20/10).
 */
export const TIPOS_DA_CENTRAL = [
	'DOCUMENTO_PARA_REVISAR',
	'PENDENCIA_DO_CORRESPONDENTE',
	'INTERESSE_NOVO',
	'SOLICITACAO_ADMINISTRATIVA',
	'RETORNO_DA_CAIXA',
	'PROCESSO_PARADO',
	'CLIENTE_SEM_CONTATO',
	'DESISTENCIA_AVISADA',
	'NEGOCIACAO_CANCELADA',
	'AVISO_LGPD',
	'CONSULTA_DE_CREDITO',
	'PROCESSO_ATRIBUIDO',
	'SIMULACAO_PRONTA',
	'LEAD_ENVIADO',
	'FOLLOW_UP',
	'FORMULARIO_LIBERADO',
	'CARTEIRA_RECEBIDA',
	'ACAO_DA_GERENTE',
	'LEAD_SEM_CONTATO',
	'LEAD_DEVOLVIDO',
	'DISTRIBUICAO_PAUSADA',
	'CONVERSA_PARA_A_EQUIPE',
] as const
export type TipoDaCentral = (typeof TIPOS_DA_CENTRAL)[number]

export type AssuntoDaCentral = 'documentos' | 'financiamento' | 'clientes' | 'negociacoes' | 'equipe'

/** Os assuntos do seletor, na ordem dele. A API não cria categoria: o site soma os tipos (spec de 21/09). */
export const ASSUNTOS_DA_CENTRAL: Record<
	AssuntoDaCentral,
	{ rotulo: string; tipos: readonly TipoDaCentral[] }
> = {
	documentos: {
		rotulo: 'Documentos',
		tipos: ['DOCUMENTO_PARA_REVISAR', 'PENDENCIA_DO_CORRESPONDENTE', 'FORMULARIO_LIBERADO'],
	},
	financiamento: {
		rotulo: 'Financiamento',
		tipos: [
			'RETORNO_DA_CAIXA',
			'PROCESSO_PARADO',
			'PROCESSO_ATRIBUIDO',
			'SIMULACAO_PRONTA',
			'CONSULTA_DE_CREDITO',
		],
	},
	clientes: {
		rotulo: 'Clientes e leads',
		tipos: [
			'LEAD_ENVIADO',
			'LEAD_SEM_CONTATO',
			'LEAD_DEVOLVIDO',
			'DISTRIBUICAO_PAUSADA',
			'CONVERSA_PARA_A_EQUIPE',
			'INTERESSE_NOVO',
			'CLIENTE_SEM_CONTATO',
			'FOLLOW_UP',
		],
	},
	negociacoes: { rotulo: 'Negociações', tipos: ['DESISTENCIA_AVISADA', 'NEGOCIACAO_CANCELADA'] },
	equipe: {
		rotulo: 'Equipe e conformidade',
		tipos: ['SOLICITACAO_ADMINISTRATIVA', 'CARTEIRA_RECEBIDA', 'ACAO_DA_GERENTE', 'AVISO_LGPD'],
	},
}
/** De quem é a próxima ação: "o corretor precisa corrigir", "o correspondente precisa verificar o arquivo". */
export type QuemAge = 'CORRETOR' | 'CORRESPONDENTE' | 'GERENTE' | 'FINANCEIRO' | 'AVISO'

export const QUEM_AGE: Record<QuemAge, { rotulo: string; noVazio: string }> = {
	CORRETOR: { rotulo: 'Corretor', noVazio: 'para o corretor' },
	CORRESPONDENTE: { rotulo: 'Correspondente', noVazio: 'para o correspondente' },
	GERENTE: { rotulo: 'Gerente', noVazio: 'para o Gerente' },
	FINANCEIRO: { rotulo: 'Financeiro', noVazio: 'para o financeiro' },
	AVISO: { rotulo: 'Só aviso', noVazio: 'que seja só aviso' },
}

/**
 * O papel a quem o aviso se destina quando ninguém falta. É a tabela do Gerente, que recebe a sobra de todos
 * (`responsavelOuGerentes`). O `RETORNO_DA_CAIXA` que chega ao Gerente como quem registra o financeiro (task 69)
 * fica com o corretor: é o mesmo tipo, e separar pediria um tipo novo no banco.
 */
const DONO_DO_TIPO: Record<TipoDaCentral, QuemAge> = {
	DOCUMENTO_PARA_REVISAR: 'CORRESPONDENTE',
	PROCESSO_ATRIBUIDO: 'CORRESPONDENTE',
	PROCESSO_PARADO: 'CORRESPONDENTE',
	PENDENCIA_DO_CORRESPONDENTE: 'CORRETOR',
	FORMULARIO_LIBERADO: 'CORRETOR',
	RETORNO_DA_CAIXA: 'CORRETOR',
	SIMULACAO_PRONTA: 'CORRETOR',
	CONSULTA_DE_CREDITO: 'CORRETOR',
	// só chega a quem recebe o envio: a gerente que o recebe de outra é quem aceita (task 118)
	LEAD_ENVIADO: 'GERENTE',
	INTERESSE_NOVO: 'CORRETOR',
	CLIENTE_SEM_CONTATO: 'CORRETOR',
	FOLLOW_UP: 'CORRETOR',
	CARTEIRA_RECEBIDA: 'CORRETOR',
	// a distribuição automática (08/12/2026): a cobrança é do corretor que aceitou (a gerente recebe o aviso de 3 h); o
	// lead devolvido, da gerente, que manda à mão; a saída por falta de resposta, do corretor, que volta quando puder
	LEAD_SEM_CONTATO: 'CORRETOR',
	LEAD_DEVOLVIDO: 'GERENTE',
	DISTRIBUICAO_PAUSADA: 'CORRETOR',
	CONVERSA_PARA_A_EQUIPE: 'GERENTE',
	SOLICITACAO_ADMINISTRATIVA: 'GERENTE',
	DESISTENCIA_AVISADA: 'GERENTE',
	NEGOCIACAO_CANCELADA: 'AVISO',
	AVISO_LGPD: 'AVISO',
	// a gerente fez no lugar do corretor ou do correspondente (21/12): só informa
	ACAO_DA_GERENTE: 'AVISO',
}

/**
 * Quem age no aviso, para quem lê. Fora o Gerente, o aviso é ação de quem o recebeu, menos o que só informa;
 * o `DESISTENCIA_AVISADA` que chega ao corretor é o "Venda mantida" (task 35).
 */
export function quemAge(tipo: TipoDaCentral, papel: Papel): QuemAge {
	const dono = DONO_DO_TIPO[tipo]
	if (dono === 'AVISO') return 'AVISO'
	if (papel === 'GERENTE') return dono
	if (tipo === 'DESISTENCIA_AVISADA') return 'AVISO'
	return papel
}

/** O nome do tipo no seletor: o título da G04 (`ALERTAS`), o "Venda mantida" do corretor e o aviso da LGPD. */
export function rotuloDoTipo(tipo: TipoDaCentral, papel: Papel): string {
	if (tipo === 'AVISO_LGPD') return 'Aviso LGPD'
	if (tipo === 'DESISTENCIA_AVISADA' && papel === 'CORRETOR') return 'Venda mantida'
	return ALERTAS[tipo].titulo
}

const ORDEM_DOS_ASSUNTOS = Object.keys(ASSUNTOS_DA_CENTRAL) as AssuntoDaCentral[]
const ORDEM_DE_QUEM = Object.keys(QUEM_AGE) as QuemAge[]

export interface FiltrosDaCentral {
	assunto: AssuntoDaCentral | null
	/** Só vale dentro do assunto. */
	tipo: TipoDaCentral | null
	quem: QuemAge | null
}

export const SEM_FILTRO: FiltrosDaCentral = { assunto: null, tipo: null, quem: null }

/** A aba e os filtros da URL (`?aba=todas&assunto=documentos&tipo=...&quem=CORRESPONDENTE`). */
export function lerFiltrosDaCentral(consulta: ConsultaDaUrl): {
	aba: AbaDaCentral
	filtros: FiltrosDaCentral
} {
	const assunto = lerFiltro(consulta, 'assunto', ORDEM_DOS_ASSUNTOS)
	const tipo = lerFiltro(consulta, 'tipo', TIPOS_DA_CENTRAL)
	return {
		aba: lerFiltro(consulta, 'aba', ['todas'] as const) ?? 'nao-lidas',
		filtros: {
			assunto,
			tipo: assunto && tipo && ASSUNTOS_DA_CENTRAL[assunto].tipos.includes(tipo) ? tipo : null,
			quem: lerFiltro(consulta, 'quem', ORDEM_DE_QUEM),
		},
	}
}

export const filtrandoACentral = (filtros: FiltrosDaCentral) =>
	filtros.assunto !== null || filtros.quem !== null

/** Os tipos que o filtro deixa passar: `null` sem filtro; vazio quando a combinação não cabe em tipo nenhum. */
export function tiposDoFiltro(filtros: FiltrosDaCentral, papel: Papel): TipoDaCentral[] | null {
	if (!filtrandoACentral(filtros)) return null
	const doAssunto = (tipo: TipoDaCentral) =>
		filtros.tipo
			? tipo === filtros.tipo
			: !filtros.assunto || ASSUNTOS_DA_CENTRAL[filtros.assunto].tipos.includes(tipo)
	return TIPOS_DA_CENTRAL.filter(
		tipo => doAssunto(tipo) && (!filtros.quem || quemAge(tipo, papel) === filtros.quem),
	)
}

type ContagemDaCentral = LeituraDaCentral['contagem']

/**
 * O número de cada tipo na aba aberta: as não lidas em "Não lidas", o total em "Todas". Com a API de antes do
 * `naoLidasPorTipo`, a aba "Não lidas" só sabe o total: serve para saber quais opções existem, sem número.
 */
function contagemDaAba(contagem: ContagemDaCentral, aba: AbaDaCentral) {
	if (aba === 'todas') return { porTipo: contagem.porTipo, numeros: true }
	if (contagem.naoLidasPorTipo) return { porTipo: contagem.naoLidasPorTipo, numeros: true }
	return { porTipo: contagem.porTipo, numeros: false }
}

const somar = (porTipo: Record<string, number>, tipos: readonly string[]) =>
	tipos.reduce((total, tipo) => total + (porTipo[tipo] ?? 0), 0)

/** Quantos há na aba, para o "Ver mais": sem filtro, o da aba; com filtro, a soma dos tipos dele. */
export function quantosNaAba(
	contagem: ContagemDaCentral,
	aba: AbaDaCentral,
	tipos: readonly string[] | null,
): number {
	if (!tipos) return aba === 'nao-lidas' ? contagem.naoLidas : contagem.total
	const { porTipo, numeros } = contagemDaAba(contagem, aba)
	// a API de antes só diz o total por tipo: as não lidas do filtro não passam das não lidas da caixa
	return numeros ? somar(porTipo, tipos) : Math.min(somar(porTipo, tipos), contagem.naoLidas)
}

/**
 * As não lidas que o "Marcar estas como lidas" marcaria. `null` com a API antiga: ela descarta o `tipos` do
 * corpo e marcaria todas, então o botão fica desligado até a API nova subir.
 */
export function naoLidasDoFiltro(contagem: ContagemDaCentral, tipos: readonly string[]): number | null {
	return contagem.naoLidasPorTipo ? somar(contagem.naoLidasPorTipo, tipos) : null
}

/**
 * Os números das abas. Com filtro, contam o que a lista do filtro tem (lista de revisão §2, "Contagem que não é a
 * da lista"); com a API de antes do `naoLidasPorTipo`, a aba "Não lidas" fica com o número de antes.
 */
export function contagemDasAbas(
	contagem: ContagemDaCentral,
	tipos: readonly string[] | null,
): { total: number; naoLidas: number } {
	if (!tipos) return { total: contagem.total, naoLidas: contagem.naoLidas }
	return {
		total: somar(contagem.porTipo, tipos),
		naoLidas: contagem.naoLidasPorTipo ? somar(contagem.naoLidasPorTipo, tipos) : contagem.naoLidas,
	}
}

export type ChaveDoFiltro = 'assunto' | 'tipo' | 'quem'

export interface SeletorDaCentral {
	chave: ChaveDoFiltro
	/** O nome para o leitor de tela: "Filtrar por assunto: Documentos". */
	nome: string
	/** O que o gatilho mostra: a opção escolhida, sem número, ou o "todos". */
	rotulo: string
	/** O id da opção escolhida (`''` é o "todos"): o rótulo da opção leva o número, e o do gatilho não. */
	escolhido: string
	opcoes: { id: string; rotulo: string }[]
}

/**
 * Os seletores da barra (filtros de 20/10, decisão 1). Cada um mostra as opções com aviso na aba, com o número
 * dela, e a escolhida mesmo zerada; some quando sobraria uma opção só e nada está escolhido. O número de um
 * seletor não leva em conta os outros dois, como as abas não levam em conta o filtro.
 */
export function seletoresDaCentral({
	contagem,
	aba,
	filtros,
	papel,
}: {
	contagem: ContagemDaCentral
	aba: AbaDaCentral
	filtros: FiltrosDaCentral
	papel: Papel
}): SeletorDaCentral[] {
	const { porTipo, numeros } = contagemDaAba(contagem, aba)
	function seletor<T extends string>(
		chave: ChaveDoFiltro,
		nome: string,
		todos: string,
		ids: readonly T[],
		escolhido: T | null,
		rotuloDe: (id: T) => string,
		tiposDe: (id: T) => readonly string[],
	): SeletorDaCentral | null {
		const comAviso = ids.filter(id => id === escolhido || somar(porTipo, tiposDe(id)) > 0)
		if (comAviso.length <= 1 && !escolhido) return null
		const opcoes = comAviso.map(id => {
			const rotulo = rotuloDe(id)
			return { id, rotulo: numeros ? `${rotulo} · ${somar(porTipo, tiposDe(id))}` : rotulo }
		})
		return {
			chave,
			nome,
			rotulo: escolhido ? rotuloDe(escolhido) : todos,
			escolhido: escolhido ?? '',
			opcoes: comTodos(todos, opcoes),
		}
	}

	const assunto = seletor(
		'assunto',
		'Filtrar por assunto',
		'Todos os assuntos',
		ORDEM_DOS_ASSUNTOS,
		filtros.assunto,
		id => ASSUNTOS_DA_CENTRAL[id].rotulo,
		id => ASSUNTOS_DA_CENTRAL[id].tipos,
	)
	const tipo = filtros.assunto
		? seletor(
				'tipo',
				'Filtrar por tipo',
				'Todos os tipos',
				ASSUNTOS_DA_CENTRAL[filtros.assunto].tipos,
				filtros.tipo,
				id => rotuloDoTipo(id, papel),
				id => [id],
			)
		: null
	const quem = seletor(
		'quem',
		'Filtrar por quem age',
		'Todos os responsáveis',
		ORDEM_DE_QUEM,
		filtros.quem,
		id => QUEM_AGE[id].rotulo,
		id => TIPOS_DA_CENTRAL.filter(t => quemAge(t, papel) === id),
	)
	return [assunto, tipo, quem].filter((s): s is SeletorDaCentral => s !== null)
}

/** O vazio que diz que foi o filtro que não achou nada (o N3 das listas); `null` sem filtro. */
export function vazioDoFiltro(aba: AbaDaCentral, filtros: FiltrosDaCentral, papel: Papel): string | null {
	if (!filtrandoACentral(filtros)) return null
	const base = aba === 'nao-lidas' ? 'Nenhuma notificação não lida' : 'Nenhuma notificação'
	const onde = filtros.tipo
		? ` em "${rotuloDoTipo(filtros.tipo, papel)}"`
		: filtros.assunto
			? ` em "${ASSUNTOS_DA_CENTRAL[filtros.assunto].rotulo}"`
			: ''
	const quem = filtros.quem ? ` ${QUEM_AGE[filtros.quem].noVazio}` : ''
	return `${base}${onde}${quem}.`
}
