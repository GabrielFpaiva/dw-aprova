import type { FollowUp } from '@followup/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class FollowUpRepository {
	abstract findById(id: string, tx?: Transaction): Promise<FollowUp | null>

	/** O mesmo, travado (`FOR UPDATE`) até o fim da transação: todo caminho que o muda lê por aqui. */
	abstract findByIdTravado(id: string, tx: Transaction): Promise<FollowUp | null>

	/**
	 * O follow-up vivo do cliente, travado; há no máximo um (índice único parcial
	 * `follow_up_ativo_do_cliente`). É por aqui que quem agenda confere se já existe.
	 */
	abstract ativoDoClienteTravado(clienteId: string, tx: Transaction): Promise<FollowUp | null>

	/** Insere o novo ou atualiza o existente pelo id. */
	abstract salvar(followUp: FollowUp, tx?: Transaction): Promise<void>

	/**
	 * O cliente voltou a negociar depois que o follow-up nasceu: uma negociação ou um processo da Caixa
	 * criados depois dele (`RETOMADO`). Nunca volta a ser falso — o follow-up retomado sai de toda fila.
	 */
	abstract retomado(id: string, tx?: Transaction): Promise<boolean>

	/**
	 * O corretor que cuida do follow-up (decisão 4): o de origem do lead, se ativo; senão o responsável
	 * pelo cliente, se ativo; `null` quando nenhum — aí é do Gerente (`DONO_DO_FOLLOW_UP`).
	 */
	abstract donoDe(id: string, tx?: Transaction): Promise<string | null>
}
