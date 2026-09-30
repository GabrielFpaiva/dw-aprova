import { rotuloDoEstadoCivil } from './estadoCivil'
import { data } from './formatar'

/**
 * A linha de dados do cabeçalho do cliente (A04, B16, D05): "CPF …  ·  telefone  ·  estado civil  ·
 * cliente desde …". O estado civil (task 57) só aparece para quem declarou.
 */
export function dadosDoCabecalhoDoCliente(cliente: {
	cpf: string
	telefone: string | null
	estadoCivil?: string | null
	desdeEm: Date
}): string {
	return [
		`CPF ${cliente.cpf}`,
		cliente.telefone,
		rotuloDoEstadoCivil(cliente.estadoCivil),
		`cliente desde ${data(cliente.desdeEm)}`,
	]
		.filter(Boolean)
		.join('  ·  ')
}
