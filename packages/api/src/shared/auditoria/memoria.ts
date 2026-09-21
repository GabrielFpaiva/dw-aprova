import type { Transaction } from '@shared/types/UnitOfWork'

const MARCA = Symbol('transacaoEmMemoria')

/**
 * A transação dos repositórios Mock que rodam sem Postgres — o `MockEstoqueRepository`, cujo
 * teste de rollback existe justamente para rodar "sem PostgreSQL".
 *
 * Antes era `{} as Transaction`, e isso bastava enquanto só o repositório Mock a lia. Com a
 * auditoria, o evento é gravado pela transação da ação; recebendo esta, `gravarEventos` guarda
 * o evento em `eventosEmMemoria` em vez de ir ao banco. **Só Mock cria esta marca**: qualquer
 * outra transação vai ao Postgres, então nada cai em memória por engano em produção.
 */
export function transacaoEmMemoria(): Transaction {
	return { [MARCA]: true } as unknown as Transaction
}

export function ehTransacaoEmMemoria(tx: Transaction): boolean {
	return (tx as unknown as Record<symbol, unknown>)[MARCA] === true
}

export interface EventoEmMemoria {
	acao: string
	autorTipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
	autorId: string | null
	entidade: string
	entidadeId: string
	clienteId: string | null
	dados: Record<string, unknown>
}

/**
 * Os eventos gravados por transação em memória. Não desfaz junto com o rollback do Mock: o
 * evento é gravado depois das escritas da ação, então uma ação que falha antes não chega aqui.
 */
export const eventosEmMemoria: EventoEmMemoria[] = []

export function limparEventosEmMemoria(): void {
	eventosEmMemoria.length = 0
}
