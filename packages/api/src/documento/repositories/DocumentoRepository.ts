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

	/** Sem recorte, a fila inteira — a do administrador geral. */
	abstract findPorSituacao(
		situacoes: SituacaoDocumento[],
		pagina: Pagina,
		tx?: Transaction,
		recorte?: RecorteDeDocumentos,
	): Promise<Documento[]>

	/**
	 * A fila de correções do corretor: `DEVOLVIDO` **em aberto** — nenhum documento do mesmo
	 * cliente e tipo chegou depois dele (`AGUARDANDO_REVISAO`, `APROVADO` ou outro `DEVOLVIDO`).
	 * Devolvido é terminal e o reenvio nasce documento novo, então sem essa condição a correção já
	 * reanexada ficaria na fila para sempre. Compara cliente e tipo, e não o par com a negociação:
	 * o devolvido do onboarding volta anexado na negociação. `ENVIANDO` não fecha — o arquivo ainda
	 * não chegou. Recebe o recorte pronto, como `findPorSituacao`.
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
