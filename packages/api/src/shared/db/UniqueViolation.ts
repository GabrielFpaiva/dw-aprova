/** `unique_violation` do Postgres. */
const UNIQUE_VIOLATION = '23505'

/**
 * Reconhece a violação de unicidade que o banco levanta quando duas transações concorrentes
 * gravam a mesma chave.
 *
 * Existe porque consultar-e-então-gravar não decide corrida nenhuma: as duas transações leem
 * "não existe" antes de qualquer uma escrever. O índice único é quem arbitra, e o usecase
 * traduz a derrota dele no erro de domínio que o cliente entende — sem isto a segunda
 * requisição leva 500, e o app trata como falha do servidor algo que é resposta esperada.
 *
 * O nome da constraint é obrigatório de propósito: sem ele, uma unicidade nova na mesma
 * tabela seria silenciosamente traduzida no erro errado.
 */
export function ehViolacaoDeUnicidade(erro: unknown, constraint: string): boolean {
	// O Drizzle embrulha o erro do driver num `DrizzleQueryError` e pendura o original em
	// `cause`, então `code` e `constraint` não estão na superfície. Percorrer a corrente
	// evita depender de quantas camadas a versão do Drizzle resolveu adicionar.
	for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
		const {
			code,
			constraint: violada,
			cause,
		} = atual as {
			code?: unknown
			constraint?: unknown
			cause?: unknown
		}

		if (code === UNIQUE_VIOLATION && violada === constraint) return true
		if (cause === atual) break

		atual = cause
	}

	return false
}

/** Constraints que o domínio traduz. Ficam aqui para não espalhar string solta de schema. */
export const CONSTRAINT = {
	JORNADA_CLIENTE_UNICO: 'jornada_cliente_id_unique',
	UNIDADE_EMPREENDIMENTO_BLOCO_NUMERO_UNICO: 'unidade_empreendimento_bloco_numero_unique',
	USUARIO_EMAIL_UNICO: 'usuario_email_unique',
	CONVITE_EMAIL_PENDENTE_UNICO: 'convite_email_pendente_unico',
	INTERESSE_CLIENTE_UNIDADE_ATIVO_UNICO: 'interesse_cliente_unidade_ativo_unico',
	/** Task 93: um interesse vivo por cliente e empreendimento, no interesse sem unidade. */
	INTERESSE_CLIENTE_EMPREENDIMENTO_ATIVO_UNICO: 'interesse_cliente_empreendimento_ativo_unico',
	NEGOCIACAO_UNIDADE_ATIVA_UNICA: 'negociacao_unidade_ativa_unica',
	NEGOCIACAO_CLIENTE_ATIVA_UNICA: 'negociacao_cliente_ativa_unica',
	SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA: 'solicitacao_negociacao_pendente_unica',
	SOLICITACAO_UNIDADE_NOVA_PENDENTE_UNICA: 'solicitacao_unidade_nova_pendente_unica',
	DOCUMENTO_TIPO_VIVO_UNICO: 'documento_tipo_vivo_unico',
	DOCUMENTO_PERSONALIZADO_VIVO_UNICO: 'documento_personalizado_vivo_unico',
	VISITA_INTERESSE_VIVA_UNICA: 'visita_interesse_viva_unica',
	SIMULACAO_PDF_CHAVE_UNICO: 'simulacao_pdf_chave_unico',
	NOTIFICACAO_EVENTO_DESTINATARIO_UNICO: 'notificacao_evento_destinatario_unico',
	EVENTO_SINAL_UNICO: 'evento_sinal_unico',
} as const
