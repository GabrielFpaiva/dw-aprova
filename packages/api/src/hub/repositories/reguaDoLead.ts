import type { EstadoNaFilaDoCorretor } from './LeiturasDoHub'

/**
 * A régua das ações do lead na fila, que a B02 do corretor e, desde 21/12 (pedido da Jhulyenne), a A02 da gerente
 * oferecem pelos mesmos usecases.
 */

/**
 * Para onde "Registrar" move o lead, um passo por vez. `EM_AVALIACAO` e `RECUPERADO` não têm
 * destino: o primeiro só sai por liberação ou encerramento, e o segundo é terminal.
 */
export const PROXIMO_CONTATO: Record<EstadoNaFilaDoCorretor, EstadoNaFilaDoCorretor | null> = {
	NOVO: 'CONTATO_PENDENTE',
	CONTATO_PENDENTE: 'CONTATO_REALIZADO',
	CONTATO_REALIZADO: 'EM_AVALIACAO',
	EM_AVALIACAO: null,
	RECUPERADO: null,
	SEM_POSSIBILIDADE: 'CONTATO_PENDENTE',
}

/** As jornadas que o `LiberarContinuacao` destrava: a bloqueada pelo bureau e a parada no CPF (task 58). */
const JORNADA_A_LIBERAR: ReadonlySet<string> = new Set(['BLOQUEADO_CORRETOR', 'CPF_INFORMADO'])

/**
 * Liberar (task 18) só aparece onde há o que liberar: a jornada bloqueada pelo bureau (antes da task 58)
 * ou parada em `CPF_INFORMADO`, que o `LiberarContinuacao` destrava. Desde a task 60 todo cliente nasce
 * com lead e o lead vivo não segura a negociação: sem jornada (o Hub não cria; o app cria na verificação do
 * código desde a task 29, frente 3) liberar não destrava nada, e a rota responde `NADA_A_LIBERAR` (review da
 * #183). `RECUPERADO` já continuou; `SEM_POSSIBILIDADE` volta para a fila antes.
 */
export function podeLiberar(estado: EstadoNaFilaDoCorretor, jornada: string | null): boolean {
	return (
		estado !== 'SEM_POSSIBILIDADE' &&
		estado !== 'RECUPERADO' &&
		jornada !== null &&
		JORNADA_A_LIBERAR.has(jornada)
	)
}
