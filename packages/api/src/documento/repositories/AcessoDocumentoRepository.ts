import type { Transaction } from '@shared/types/UnitOfWork'

export interface NovaConcessao {
	readonly negociacaoId: string
	readonly concedidoA: string
	readonly concedidoPor: string
	readonly motivo: string
	readonly expiraEm: Date
}

/**
 * A liberação de acesso concedida depois que o prazo comum (a data gravada no encerramento) já
 * passou — o "Pedir ao admin" da B09, decidido por `AprovarSolicitacao`.
 *
 * Append-only, como `EventoDocumentoRepository`: só `conceder` e `temConcessaoViva`, sem
 * `revogar`. A tabela `acesso_documento` carrega o trigger `acesso_documento_append_only`
 * (migration 0010) que barra `UPDATE`/`DELETE` mesmo para o dono da tabela — revogar aqui
 * seria editar uma linha de auditoria, e quem não deve mais alcançar espera a concessão
 * expirar na data que o administrador escolheu.
 */
export abstract class AcessoDocumentoRepository {
	abstract conceder(concessao: NovaConcessao, tx?: Transaction): Promise<void>

	/** Existe alguma concessão daquele usuário, para aquela negociação, ainda não vencida agora. */
	abstract temConcessaoViva(
		negociacaoId: string,
		usuarioId: string,
		agora: Date,
		tx?: Transaction,
	): Promise<boolean>
}
