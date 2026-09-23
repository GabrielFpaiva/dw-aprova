/** Os valores espelham os `pgEnum` de `shared/db/drizzle/schema/titular.ts`. */

export enum TipoPedido {
	COPIA = 'COPIA',
	CORRECAO = 'CORRECAO',
	ELIMINACAO = 'ELIMINACAO',
	/** "Com quem compartilhamos": resposta fixa, a Caixa, para a análise de crédito (P.O., 2.1). */
	COMPARTILHAMENTO = 'COMPARTILHAMENTO',
}

export enum EstadoPedido {
	RECEBIDO = 'RECEBIDO',
	IDENTIDADE_CONFIRMADA = 'IDENTIDADE_CONFIRMADA',
	EM_ANALISE = 'EM_ANALISE',
	/** O prazo para enquanto a DW espera o titular (P.O., 3.2). */
	AGUARDANDO_TITULAR = 'AGUARDANDO_TITULAR',
	RESPONDIDO = 'RESPONDIDO',
	RECUSADO = 'RECUSADO',
}

export enum CanalPedido {
	WHATSAPP = 'WHATSAPP',
	EMAIL = 'EMAIL',
	TELEFONE = 'TELEFONE',
}

export enum MeioConfirmacao {
	CONTATO_CADASTRADO = 'CONTATO_CADASTRADO',
	DOCUMENTO_CONFERIDO = 'DOCUMENTO_CONFERIDO',
}

export enum MotivoRecusa {
	NEGOCIACAO_EM_ANDAMENTO = 'NEGOCIACAO_EM_ANDAMENTO',
	PROCESSO_NA_CAIXA = 'PROCESSO_NA_CAIXA',
	CONTRATO_COM_GUARDA = 'CONTRATO_COM_GUARDA',
	OBRIGACAO_LEGAL = 'OBRIGACAO_LEGAL',
	/** O titular não provou quem é. O único motivo que encerra um pedido ainda sem identidade. */
	IDENTIDADE_NAO_CONFIRMADA = 'IDENTIDADE_NAO_CONFIRMADA',
}

export enum EnvioResposta {
	PENDENTE = 'PENDENTE',
	ENVIADO = 'ENVIADO',
	FALHOU = 'FALHOU',
	SEM_EMAIL = 'SEM_EMAIL',
}

/** Por onde a resposta chegou ao titular que não tem e-mail. */
export enum CanalResposta {
	WHATSAPP = 'WHATSAPP',
	TELEFONE = 'TELEFONE',
	PRESENCIAL = 'PRESENCIAL',
}

export enum TipoEventoPedido {
	RECEBIDO = 'RECEBIDO',
	IDENTIDADE_CONFIRMADA = 'IDENTIDADE_CONFIRMADA',
	ANALISE_INICIADA = 'ANALISE_INICIADA',
	PAUSADO = 'PAUSADO',
	RETOMADO = 'RETOMADO',
	COMENTARIO = 'COMENTARIO',
	DADOS_CORRIGIDOS = 'DADOS_CORRIGIDOS',
	AVISO_ENVIADO = 'AVISO_ENVIADO',
	RESPONDIDO = 'RESPONDIDO',
	RECUSADO = 'RECUSADO',
	RESPOSTA_REENVIADA = 'RESPOSTA_REENVIADA',
}

export const ESTADOS_FINAIS: ReadonlySet<EstadoPedido> = new Set([
	EstadoPedido.RESPONDIDO,
	EstadoPedido.RECUSADO,
])

/** Os estados de onde o pedido pode pausar, e para onde a retomada volta. */
export const ESTADOS_PAUSAVEIS: ReadonlySet<EstadoPedido> = new Set([
	EstadoPedido.RECEBIDO,
	EstadoPedido.IDENTIDADE_CONFIRMADA,
	EstadoPedido.EM_ANALISE,
])

/** Dias corridos, iguais para todos os tipos (P.O., 3.1). */
export const PRAZO_EM_DIAS = 15

export type { CampoDoCadastro as CampoCorrigivel } from '@cliente/entities'
