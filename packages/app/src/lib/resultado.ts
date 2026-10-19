export type ResultadoDoCredito = 'pode-continuar' | 'precisa-avaliar' | 'seguir'

/**
 * A 05 chama o crédito e reage ao próprio sucesso (CLAUDE.md, "Estados de passagem"; plano R4): a 06, a 07 ou
 * a guarda. Estado que o app não conhece (a API à frente) segue para a guarda, que nunca dá tela em branco.
 */
export function resultadoDoCredito(estado: string): ResultadoDoCredito {
	if (estado === 'PODE_CONTINUAR') return 'pode-continuar'
	if (estado === 'BLOQUEADO_CORRETOR') return 'precisa-avaliar'
	return 'seguir'
}
