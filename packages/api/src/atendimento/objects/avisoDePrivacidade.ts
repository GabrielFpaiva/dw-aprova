/** A página do site que diz que dados o atendimento usa (entrega 6). Um teste confere que ela existe lá. */
export const PAGINA_DE_PRIVACIDADE = 'https://dwimoveisjp.com.br/privacidade'

/**
 * Vai no fim da primeira resposta da Duda ("a primeira mensagem do bot diz para que servem, com o link da privacidade", spec).
 * Texto fixo, e não regra do prompt: é aviso de LGPD, e não pode depender de o modelo lembrar.
 */
export const AVISO_DE_PRIVACIDADE = `O que você contar aqui é usado no seu atendimento com a DW. Veja como cuidamos dos seus dados: ${PAGINA_DE_PRIVACIDADE}`
