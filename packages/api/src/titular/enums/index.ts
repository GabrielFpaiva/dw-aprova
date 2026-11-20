/** Os valores espelham os `pgEnum` de `shared/db/drizzle/schema/titular.ts`. */

export enum TipoPedido {
	COPIA = 'COPIA',
	CORRECAO = 'CORRECAO',
	ELIMINACAO = 'ELIMINACAO',
	/** "Com quem compartilhamos": resposta sugerida, o banco do financiamento (P.O., 2.1). */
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
	/** O próprio titular, dentro do app do cliente (Apple 5.1.1(v)); nasce sem usuário da equipe. */
	APP = 'APP',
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
	COPIA_GERADA = 'COPIA_GERADA',
	LINK_REENVIADO = 'LINK_REENVIADO',
	LINK_COPIADO = 'LINK_COPIADO',
	COPIA_EXPIRADA = 'COPIA_EXPIRADA',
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

/**
 * A cópia dos dados (entrega 2) fica no bucket de cópias por este tempo — o bastante para reenviar
 * o link sem gerar de novo. Depois a rotina apaga. É a cópia que some, não o original.
 */
export const GUARDA_DA_COPIA_DIAS = 7

/** Cada link assinado da cópia vale isto; reenviar gera outro, sem regerar o arquivo. */
export const VALIDADE_DO_LINK_HORAS = 72

/**
 * Teto do `.zip` da cópia. O zip sobe em streaming e não fica inteiro na memória, mas se o stream
 * não for honrado, este teto é o que impede a instância do Render de cair.
 *
 * Acompanha o limite global de upload do projeto Supabase (50 MiB, `supabase/config.toml` e o
 * plano): com 200 MB, como a spec começou, um zip entre 50 e 200 MB passaria daqui e morreria no
 * upload com um `FALHA_NO_ARMAZENAMENTO` genérico, em vez do `COPIA_GRANDE_DEMAIS` que a tela
 * explica. Subiu o limite do projeto, sobe este número junto — é o único lugar.
 */
export const MAXIMO_DA_COPIA_BYTES = 50 * 1024 * 1024

/**
 * Resposta que continua `PENDENTE` depois disto ficou para trás: o envio tem 10 s
 * (`RespostaAoTitular.limiteDoEnvioMs`), e passado um minuto ninguém mais vai gravar o resultado —
 * a requisição caiu entre o commit e o envio. A partir daí o reenvio vale, como no `FALHOU`.
 */
export const ENVIO_ESQUECIDO_MS = 60_000

export type { CampoDoCadastro as CampoCorrigivel } from '@cliente/entities'
