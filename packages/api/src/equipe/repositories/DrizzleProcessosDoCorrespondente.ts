import type { ApplicationErrors } from '@equipe/errors'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { type MovimentoDeProcesso, ProcessosDoCorrespondente } from './ProcessosDoCorrespondente'

/**
 * A implementação que responde a verdade de hoje: não existe tabela de processo.
 *
 * Carga zero para todo mundo e transferência que recusa. Não é stub esquecido — é o que o
 * banco responderia se a tabela existisse e estivesse vazia. Quando `ProcessoCaixa` nascer,
 * as duas consultas entram aqui e nenhum usecase muda.
 *
 * Recusar em vez de devolver lista vazia é deliberado: `RedistribuirProcessos` chamado com
 * ids que não existem é engano de quem chamou, e responder "movi zero processos, tudo certo"
 * faria a tela mostrar sucesso para uma redistribuição que não aconteceu.
 */
@injectable()
export class DrizzleProcessosDoCorrespondente extends ProcessosDoCorrespondente {
	async contarAbertosPorCorrespondente(ids: string[]): Promise<Map<string, number>> {
		return new Map(ids.map(id => [id, 0]))
	}

	async transferir(processoIds: string[], _destinoId: string): Promise<MovimentoDeProcesso[]> {
		const [primeiro] = processoIds
		throw new BaseError<ApplicationErrors>('PROCESSO_NAO_ENCONTRADO', { processoId: primeiro })
	}
}
