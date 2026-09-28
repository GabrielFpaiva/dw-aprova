import type { Convite } from '@equipe/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ConviteRepository {
	/**
	 * A busca é pelo hash: o token em claro nunca esteve guardado, então o usecase recebe o
	 * token do link, calcula o hash e pergunta por ele.
	 */
	abstract findByTokenHash(tokenHash: string, tx?: Transaction): Promise<Convite | null>
	/**
	 * Como `findByTokenHash`, mas travando a linha até o fim da transação.
	 *
	 * O aceite lê, decide e grava. Sem o lock, dois POSTs com o mesmo token leem
	 * `aceito_em is null` ao mesmo tempo, os dois passam pela regra de uso único e os dois
	 * chegam a criar conta no Auth — o perdedor queima uma chamada de admin e responde
	 * `EMAIL_JA_CADASTRADO` em vez de `CONVITE_JA_UTILIZADO`. Mesma correção que o `lead`
	 * recebeu ao travar a linha que uma transição vai sobrescrever.
	 */
	abstract findByTokenHashParaAtualizar(tokenHash: string, tx: Transaction): Promise<Convite | null>
	/**
	 * Pelo id, que é o que a linha da equipe carrega, travando a linha: o reenvio troca o
	 * token, e dois cliques seguidos no "Reenviar convite" não podem se atropelar.
	 */
	abstract findByIdParaAtualizar(id: string, tx: Transaction): Promise<Convite | null>
	/** Só o que ainda não foi aceito. Convite aceito é histórico, não pendência. */
	abstract findPendentePorEmail(email: string, tx?: Transaction): Promise<Convite | null>
	abstract insert(convite: Convite, tx?: Transaction): Promise<void>
	abstract save(convite: Convite, tx?: Transaction): Promise<void>
}
