import type { Transaction } from '@shared/types/UnitOfWork'
import type { PlataformaDispositivo } from './DispositivoRepository'

export interface DispositivoDaEquipe {
	id: string
	usuarioId: string
	token: string
	plataforma: PlataformaDispositivo
}

/**
 * Os aparelhos onde alguém da equipe recebe push do Hub. Porta irmã de `DispositivoRepository`, que é
 * do cliente: tabela própria (`dispositivo_da_equipe`), mesma regra de token único no sistema.
 */
export abstract class DispositivoDaEquipeRepository {
	/**
	 * Grava o aparelho, ou reaponta para este usuário o token que já existia. Devolve `true` quando o
	 * token já estava no banco (outra pessoa entrou no mesmo aparelho, ou o mesmo reabriu o app).
	 */
	abstract registrar(
		usuarioId: string,
		token: string,
		plataforma: PlataformaDispositivo,
		tx?: Transaction,
	): Promise<boolean>

	/** Apaga o aparelho daquele usuário. Devolve o que foi apagado, ou `null`. */
	abstract remover(usuarioId: string, token: string, tx?: Transaction): Promise<DispositivoDaEquipe | null>

	abstract doUsuario(usuarioId: string, tx?: Transaction): Promise<DispositivoDaEquipe[]>

	/** Mantém no máximo `limite` aparelhos por usuário, descartando os de `visto_em` mais antigo. */
	abstract podarExcedentes(usuarioId: string, limite: number, tx?: Transaction): Promise<number>

	/** Apaga por token, sem usuário: o transporte disse que o aparelho não existe mais. */
	abstract descartar(token: string, tx?: Transaction): Promise<void>
}
