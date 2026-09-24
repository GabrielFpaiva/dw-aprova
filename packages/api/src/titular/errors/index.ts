export type DomainErrors =
	| 'PEDIDO_EM_ESTADO_INVALIDO'
	/** Recusar antes de a identidade estar confirmada só vale pelo motivo `IDENTIDADE_NAO_CONFIRMADA`. */
	| 'RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO'
	| 'CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO'
	| 'RECEBIDO_EM_NO_FUTURO'
	| 'TEXTO_OBRIGATORIO'
	| 'REENVIO_SEM_FALHA'
	| 'PEDIDO_CORROMPIDO'

export type ApplicationErrors =
	| 'PEDIDO_NAO_ENCONTRADO'
	| 'CLIENTE_NAO_ENCONTRADO'
	/** Nada a corrigir: nenhum campo veio, ou todos vieram iguais ao cadastro. */
	| 'CORRECAO_SEM_CAMPOS'
	/** O titular não tem e-mail, e a resposta não disse por onde foi entregue. */
	| 'RESPOSTA_SEM_CANAL'
