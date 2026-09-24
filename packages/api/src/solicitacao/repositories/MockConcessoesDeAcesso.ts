import type { Negociacao } from '@negociacao/entities'
import { injectable } from 'tsyringe-neo'
import { ConcessoesDeAcesso, type NovaConcessaoDeAcesso } from './ConcessoesDeAcesso'

/**
 * O fake deste módulo para o port de `documento`. Não recalcula a regra do prazo de acesso — isso
 * pertenceria à implementação de `documento`, não a este teste — só guarda, em memória, se o
 * teste marcou o prazo como expirado e o que foi concedido, para os usecases de `solicitacao`
 * serem testados sem depender de `documento` estar presente.
 */
@injectable()
export class MockConcessoesDeAcesso extends ConcessoesDeAcesso {
	/** O teste chama antes de exercitar o usecase, para simular o que `alcanca` responderia. */
	prazoExpiradoPara = new Set<string>()
	readonly concedidas: NovaConcessaoDeAcesso[] = []

	private chave(negociacaoId: string, usuarioId: string): string {
		return `${negociacaoId}:${usuarioId}`
	}

	/** Marca, para esta negociação e este corretor, que o prazo comum já expirou. */
	marcarExpirado(negociacaoId: string, usuarioId: string): void {
		this.prazoExpiradoPara.add(this.chave(negociacaoId, usuarioId))
	}

	async prazoComumExpirou(negociacao: Negociacao, usuarioId: string): Promise<boolean> {
		return this.prazoExpiradoPara.has(this.chave(negociacao.id.value, usuarioId))
	}

	async conceder(concessao: NovaConcessaoDeAcesso): Promise<void> {
		this.concedidas.push(concessao)
	}
}
