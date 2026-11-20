import type { TomSelo } from '../Selo'

/** Os rótulos dos enums de `packages/api/src/titular/enums`, como a `A15` e a `A16` escrevem. */

export type TipoDoPedido = 'COPIA' | 'CORRECAO' | 'ELIMINACAO' | 'COMPARTILHAMENTO'

export type EstadoDoPedido =
	| 'RECEBIDO'
	| 'IDENTIDADE_CONFIRMADA'
	| 'EM_ANALISE'
	| 'AGUARDANDO_TITULAR'
	| 'RESPONDIDO'
	| 'RECUSADO'

export const TIPO_DO_PEDIDO: Record<TipoDoPedido, string> = {
	COPIA: 'Cópia dos dados',
	CORRECAO: 'Correção',
	ELIMINACAO: 'Eliminação',
	COMPARTILHAMENTO: 'Com quem compartilhamos',
}

/** O título da `A16`: "Eliminação de dados · Ana Paula Santos". */
export const TITULO_DO_PEDIDO: Record<TipoDoPedido, string> = {
	COPIA: 'Cópia dos dados',
	CORRECAO: 'Correção de dados',
	ELIMINACAO: 'Eliminação de dados',
	COMPARTILHAMENTO: 'Com quem compartilhamos',
}

export const CANAL_DO_PEDIDO = {
	WHATSAPP: 'WhatsApp',
	EMAIL: 'E-mail',
	TELEFONE: 'Telefone',
	APP: 'App',
} as const

export const ESTADO_DO_PEDIDO: Record<EstadoDoPedido, { rotulo: string; tom: TomSelo }> = {
	RECEBIDO: { rotulo: 'Recebido', tom: 'neutro' },
	IDENTIDADE_CONFIRMADA: { rotulo: 'Identidade confirmada', tom: 'neutro' },
	EM_ANALISE: { rotulo: 'Em análise', tom: 'info' },
	AGUARDANDO_TITULAR: { rotulo: 'Aguardando titular', tom: 'warn' },
	RESPONDIDO: { rotulo: 'Respondido', tom: 'green' },
	RECUSADO: { rotulo: 'Recusado', tom: 'danger' },
}

export const MEIO_DE_CONFIRMACAO = {
	CONTATO_CADASTRADO: 'Contato cadastrado',
	DOCUMENTO_CONFERIDO: 'Documento conferido',
} as const

export const MOTIVO_DE_RECUSA = {
	NEGOCIACAO_EM_ANDAMENTO: 'Negociação em andamento',
	PROCESSO_NA_CAIXA: 'Processo de financiamento em análise',
	CONTRATO_COM_GUARDA: 'Contrato assinado com guarda exigida',
	OBRIGACAO_LEGAL: 'Obrigação legal ou regulatória',
	IDENTIDADE_NAO_CONFIRMADA: 'Identidade não confirmada',
} as const

export const CANAL_DA_RESPOSTA = {
	WHATSAPP: 'WhatsApp',
	TELEFONE: 'Telefone',
	PRESENCIAL: 'Presencial',
} as const

/** Como a resposta chegou ao titular sem e-mail, no subtítulo da A16 ("entregue por WhatsApp"). */
export const ENTREGA_DA_RESPOSTA: Record<keyof typeof CANAL_DA_RESPOSTA, string> = {
	WHATSAPP: 'entregue por WhatsApp',
	TELEFONE: 'entregue por telefone',
	PRESENCIAL: 'entregue pessoalmente',
}

/**
 * Quem registra e atende pedido do titular — o `QUEM_ATENDE_O_TITULAR` da API
 * (`packages/api/src/titular/papeis.ts`): o Gerente.
 */
export const QUEM_ATENDE_O_TITULAR: 'GERENTE'[] = ['GERENTE']
