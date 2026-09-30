import type { CreditoDoCadastro } from '@/components/hub/gerente/NovoCliente'

/**
 * Se a A14.3 oferece "Abrir um lead". O `AbrirLead` só aceita o cliente do Hub sem jornada (bureau
 * desligado, `null`) ou com a consulta esgotada, e o `POST /clientes` nunca devolve esgotada: é a
 * primeira tentativa. Liberado já segue para negociação, e bloqueado nasce com o lead aberto.
 *
 * Nunca ao Gerente: o `AbrirLead` é só do corretor. Desde a task 60 o cadastro já abre o lead, para
 * os dois, e a tela abre o cliente logo depois (`resultado: null`).
 */
export function ofereceAbrirLead(credito: CreditoDoCadastro, doGerente = false): boolean {
	return !doGerente && credito === null
}
