import type { Negociacao } from '@negociacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface NovaConcessaoDeAcesso {
	readonly negociacaoId: string
	readonly concedidoA: string
	readonly concedidoPor: string
	readonly motivo: string
}

/**
 * O que `AbrirSolicitacao` e `AprovarSolicitacao` precisam saber e gravar sobre acesso a
 * documento — e nada além disso. `documento` é quem implementa: é lá que a regra do prazo de acesso
 * (`alcanca`) e a tabela `acesso_documento` moram. O port mora em `solicitacao` de propósito,
 * para a aresta entre os dois módulos apontar numa direção só — `documento` já depende de
 * `solicitacao` (`PedirLiberacaoDeAcesso` chama `AbrirSolicitacao`); sem esta inversão, a
 * dependência também correria no sentido contrário, e uma mudança na regra de acesso
 * ondularia para dentro do módulo de solicitação e de volta.
 *
 * `conceder` não recebe `expiraEm`: quantos dias a concessão dura é decisão de `documento` — o
 * prazo de acesso da G05 vigente quando ela é dada (`prazosVigentes`). Se um dia quem libera
 * escolher o prazo caso a caso, o campo entra na implementação de `documento` e nesta porta —
 * `solicitacao` não muda.
 */
export abstract class ConcessoesDeAcesso {
	/**
	 * Só o prazo comum (a data gravada no encerramento) já expirou, sem olhar concessões já vivas — a pergunta que
	 * `AbrirSolicitacao` faz para decidir se o pedido é legítimo. Uma concessão anterior não
	 * impede um novo pedido; ela só importa para quem lê o documento depois.
	 */
	abstract prazoComumExpirou(negociacao: Negociacao, usuarioId: string, agora?: Date): Promise<boolean>

	abstract conceder(concessao: NovaConcessaoDeAcesso, tx?: Transaction): Promise<void>
}
