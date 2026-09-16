export enum SituacaoDocumento {
	/** A linha existe, o arquivo ainda não subiu. Ver a seção 5 da spec. */
	ENVIANDO = 'ENVIANDO',
	AGUARDANDO_REVISAO = 'AGUARDANDO_REVISAO',
	APROVADO = 'APROVADO',
	DEVOLVIDO = 'DEVOLVIDO',
}

export enum OrigemDocumento {
	/** O cliente enviou pelo app, no onboarding. */
	APP = 'APP',
	/** O cliente mandou por WhatsApp ao corretor, que anexou no Hub. */
	WHATSAPP = 'WHATSAPP',
}

/**
 * "Vivo" é a negação de `DEVOLVIDO`, e só dela.
 *
 * É a mesma condição do índice único parcial `documento_tipo_vivo_unico`, e mora aqui
 * porque a entidade e o schema precisam concordar. `APROVADO` é vivo: ele ocupa a vaga do
 * tipo, senão o corretor anexaria um segundo comprovante de residência por cima do aprovado.
 */
export const SITUACOES_VIVAS: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.ENVIANDO,
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
])
