import { ALERTAS } from './alertas'
import { INTERVALO_DA_RELEITURA_MS, INTERVALO_DAS_LISTAS_DE_CHEGADA_MS } from './api'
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
	contagem: { total: number; naoLidas: number; porTipo: Record<string, number> }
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
			return papel === 'CORRETOR' && clienteId ? `/dwhub/clientes/${clienteId}/documentos` : null
		// o envio do Gerente (task 63): o "Aceitar" é o primeiro bloco da B02
		case 'lead':
			return corretorOuGerente(papel) ? '/dwhub/leads' : null
		case 'follow_up':
			return corretorOuGerente(papel) ? '/dwhub/follow-ups' : null
		// quem recebeu a carteira ou os processos de outra pessoa (task 98): a lista dele
		case 'usuario':
			if (papel === 'CORRETOR') return '/dwhub/clientes'
			return papel === 'CORRESPONDENTE' ? '/dwhub/financiamentos' : null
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

export function caminhoDaCentral(aba: AbaDaCentral, limite: number): string {
	return aba === 'nao-lidas'
		? `/notificacoes?naoLidas=true&limite=${limite}`
		: `/notificacoes?limite=${limite}`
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
		tipos: ['LEAD_ENVIADO', 'INTERESSE_NOVO', 'CLIENTE_SEM_CONTATO', 'FOLLOW_UP'],
	},
	negociacoes: { rotulo: 'Negociações', tipos: ['DESISTENCIA_AVISADA', 'NEGOCIACAO_CANCELADA'] },
	equipe: {
		rotulo: 'Equipe e conformidade',
		tipos: ['SOLICITACAO_ADMINISTRATIVA', 'CARTEIRA_RECEBIDA', 'AVISO_LGPD'],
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
	LEAD_ENVIADO: 'CORRETOR',
	INTERESSE_NOVO: 'CORRETOR',
	CLIENTE_SEM_CONTATO: 'CORRETOR',
	FOLLOW_UP: 'CORRETOR',
	CARTEIRA_RECEBIDA: 'CORRETOR',
	SOLICITACAO_ADMINISTRATIVA: 'GERENTE',
	DESISTENCIA_AVISADA: 'GERENTE',
	NEGOCIACAO_CANCELADA: 'AVISO',
	AVISO_LGPD: 'AVISO',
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
