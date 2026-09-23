export enum SituacaoDocumento {
	/** A linha existe, o arquivo ainda não subiu. Ver a seção 5 da spec. */
	ENVIANDO = 'ENVIANDO',
	AGUARDANDO_REVISAO = 'AGUARDANDO_REVISAO',
	APROVADO = 'APROVADO',
	DEVOLVIDO = 'DEVOLVIDO',
	/**
	 * O `ENVIANDO` que a varredura recolheu: o navegador nunca confirmou o upload.
	 *
	 * **Não é `DEVOLVIDO`**, e a diferença não é de gosto. `DEVOLVIDO` significa que o
	 * correspondente olhou e recusou, carrega revisor e motivo, e a B09 o pinta como "Corrigir"
	 * em `$danger` com o motivo ao lado. Marcar upload abandonado assim diria ao corretor que
	 * alguém recusou um arquivo que ninguém chegou a ver — e exigiria inventar um motivo para
	 * preencher a frase da tela.
	 */
	ABANDONADO = 'ABANDONADO',
}

export enum OrigemDocumento {
	/** O cliente enviou pelo app, no onboarding. */
	APP = 'APP',
	/** O cliente mandou por WhatsApp ao corretor, que anexou no Hub. */
	WHATSAPP = 'WHATSAPP',
}

/**
 * "Vivo" é o que ocupa a vaga do tipo: nem `DEVOLVIDO`, nem `ABANDONADO`.
 *
 * É a mesma condição do índice único parcial `documento_tipo_vivo_unico`, e mora aqui
 * porque a entidade e o schema precisam concordar. `APROVADO` é vivo: ele ocupa a vaga do
 * tipo, senão o corretor anexaria um segundo comprovante de residência por cima do aprovado.
 *
 * `ENVIANDO` **é** vivo, de propósito — é o que impede dois uploads simultâneos do mesmo tipo.
 * O preço é que um upload abandonado segurava a vaga para sempre: é isso que a varredura de
 * `ABANDONADO` resolve, tirando a linha daqui em vez de afrouxar a regra.
 */
export const SITUACOES_VIVAS: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.ENVIANDO,
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
])
