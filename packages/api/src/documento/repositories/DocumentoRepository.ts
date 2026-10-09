import type { Documento } from '@documento/entities'
import type { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * O recorte de uma fila de documentos: os das negociações listadas **e** os sem negociação
 * (onboarding) dos clientes listados. Documento do onboarding não tem negociação a comparar,
 * então entra pelo cliente — e só ele: o cliente na lista não traz os documentos das
 * negociações dele. As duas listas vêm prontas de `NegociacaoRepository`, porque este
 * repositório não conhece a tabela de negociação. Listas vazias recortam tudo fora.
 */
export interface RecorteDeDocumentos {
	readonly negociacaoIds: readonly string[]
	readonly clienteIdsDoOnboarding: readonly string[]
}

export abstract class DocumentoRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Documento | null>

	/** Serializa decisões sobre o mesmo agregado até o commit. */
	findByIdForUpdate(id: string, tx: Transaction): Promise<Documento | null> {
		return this.findById(id, tx)
	}

	abstract findVivoDoTipo(
		clienteId: string,
		tipo: TipoDocumento,
		negociacaoId: string | null,
		tx?: Transaction,
	): Promise<Documento | null>

	abstract findDoCliente(clienteId: string, tx?: Transaction): Promise<Documento[]>

	/** O arquivo vivo da vaga personalizada (task 89): uma vaga, um vivo, como o índice único garante. */
	abstract findVivoDaVaga(personalizadoId: string, tx?: Transaction): Promise<Documento | null>

	/** `max(tentativa)` da vaga personalizada, devolvidos inclusive; `0` sem nenhum. */
	abstract ultimaTentativaDaVaga(personalizadoId: string, tx?: Transaction): Promise<number>

	/** Sem recorte, a fila inteira — a do administrador geral. */
	abstract findPorSituacao(
		situacoes: SituacaoDocumento[],
		pagina: Pagina,
		tx?: Transaction,
		recorte?: RecorteDeDocumentos,
	): Promise<Documento[]>

	/**
	 * A fila de correções do corretor: `DEVOLVIDO` **em aberto** — a devolução que nenhum reenvio
	 * fechou, pelo pareamento um a um de `devolucoesEmAberto` (`documento/objects`). Devolvido é
	 * terminal e o reenvio nasce documento novo, então sem o pareamento a correção já reanexada
	 * ficaria na fila para sempre. Recebe o recorte pronto, como `findPorSituacao`.
	 */
	abstract findDevolvidosEmAberto(
		recorte: RecorteDeDocumentos,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<Documento[]>

	abstract ultimaTentativa(
		clienteId: string,
		tipo: TipoDocumento,
		negociacaoId: string | null,
		tx?: Transaction,
	): Promise<number>

	abstract save(documento: Documento, tx?: Transaction): Promise<void>
}
