import type { AcaoDocumento, FinalidadeDownload } from '@documento/enums'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface RegistroDeEvento {
	readonly documentoId: string
	readonly usuarioId: string
	readonly acao: AcaoDocumento
	/** Nula na abertura; obrigatória no download. */
	readonly finalidade: FinalidadeDownload | null
	/** Obrigatória quando a finalidade é `OUTRO`. */
	readonly descricao: string | null
}

export interface EventoRegistrado extends RegistroDeEvento {
	readonly id: string
	readonly em: Date
}

/**
 * Toda abertura e todo download de documento.
 *
 * Append-only: não há `atualizar` nem `apagar`, e é de propósito — palavra por palavra o
 * argumento do `RedistribuicaoRepository`. Linha de auditoria que se edita deixa de servir
 * para auditar. O trigger `evento_documento_append_only` da migration 0010 fecha o que a
 * porta não expõe, dono da tabela incluído — ver o comentário em `schema/documento.ts`.
 *
 * `EventoAuditoria` — o agregado consultável da tela A12 — é da task 86e34a8w1. Isto é o
 * mesmo caminho que `redistribuicao` e `lead.motivo_liberacao` tomaram.
 */
export abstract class EventoDocumentoRepository {
	/**
	 * Devolve a linha gravada, com o `id` que o carimbo do download precisa: `Marca.
	 * registroId` aponta para este evento, e só existe depois que ele é gravado — ver a
	 * ordem de operações em `BaixarDocumento`.
	 */
	abstract registrar(evento: RegistroDeEvento, tx?: Transaction): Promise<EventoRegistrado>
	abstract listarPorDocumento(documentoId: string, tx?: Transaction): Promise<EventoRegistrado[]>
}
