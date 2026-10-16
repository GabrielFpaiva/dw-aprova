export type DomainErrors = 'CODIGO_INVALIDO' | 'DESAFIO_EXPIRADO' | 'DESAFIO_INVALIDO'

/**
 * `IDENTIFICACAO_EM_EXCESSO` é o mesmo código da camada 2 (`@cliente/errors`): o app trata um só 429.
 * `SESSAO_INVALIDA` não diz se o refresh venceu, foi revogado ou reaproveitado: o app volta para o CPF nos três.
 */
export type ApplicationErrors =
	| 'IDENTIFICACAO_EM_EXCESSO'
	| 'SESSAO_INVALIDA'
	| 'DESAFIO_INVALIDO'
	/**
	 * O desafio e o código já estão gravados, mas o e-mail não saiu (o provedor falhou ou passou do prazo). 503: o
	 * app oferece o "Reenviar".
	 */
	| 'ENVIO_INDISPONIVEL'
	/**
	 * Sem aceite, ou aceite de outra versão dos termos (task 29, frente 3): o app mostra a 03 de novo. Sai da
	 * identificação e da verificação do código (o desafio aberto antes de uma troca do texto).
	 */
	| 'TERMOS_DESATUALIZADOS'
