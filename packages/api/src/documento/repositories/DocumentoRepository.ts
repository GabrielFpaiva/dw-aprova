import type { Documento } from '@documento/entities'
import type { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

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

	abstract findPorSituacao(
		situacoes: SituacaoDocumento[],
		pagina: Pagina,
		tx?: Transaction,
		negociacaoIds?: string[],
	): Promise<Documento[]>

	/** A fila de correções. Ver a nota abaixo sobre por que recebe ids e não um corretor. */
	abstract findDevolvidosDasNegociacoes(
		negociacaoIds: string[],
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
