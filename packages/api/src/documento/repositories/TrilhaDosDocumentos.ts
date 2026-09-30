import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * Uma linha da auditoria de um documento, só com o que a linha do tempo da B09 usa. `dados` não
 * sai inteiro: o motivo vem só da devolução e a finalidade só do download — a descrição livre do
 * download ("OUTRO") fica na A12, que é do Gerente.
 */
export interface LinhaDaTrilhaDoDocumento {
	id: string
	documentoId: string
	acao: string
	em: Date
	autorTipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
	autorId: string | null
	/** Da equipe: o nome de `usuario` hoje, ou o copiado no evento se a pessoa saiu. Nulo sem usuário. */
	autorNome: string | null
	/** O papel gravado no evento, o da época; o de hoje só se a linha antiga não o tiver. */
	autorPapel: string | null
	situacao: string | null
	retomada: boolean | null
	motivo: string | null
	finalidade: string | null
}

/**
 * A leitura da trilha dos documentos de um cliente (task 14). Drizzle nos três modos, como
 * `LeiturasDoHub`: o lado de leitura é a consulta, e a auditoria só existe no Postgres.
 */
export abstract class TrilhaDosDocumentos {
	/** As linhas das ações de `ACOES_DO_HISTORICO`, destes documentos, da mais antiga à mais nova. */
	abstract linhas(
		clienteId: string,
		documentoIds: readonly string[],
		tx?: Transaction,
	): Promise<LinhaDaTrilhaDoDocumento[]>
}
