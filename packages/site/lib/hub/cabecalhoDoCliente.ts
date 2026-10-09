import { rotuloDoEstadoCivil } from './estadoCivil'
import { data } from './formatar'
import { rotuloDoPrimeiroImovel } from './primeiroImovel'

/**
 * A linha de dados do cabeçalho do cliente (A04, B16, D05): "CPF …  ·  telefone  ·  estado civil  ·
 * primeiro imóvel  ·  cliente desde …". O estado civil (task 57) e o primeiro imóvel (task 84) só
 * aparecem para quem respondeu.
 */
export function dadosDoCabecalhoDoCliente(cliente: {
	cpf: string
	telefone: string | null
	estadoCivil?: string | null
	primeiroImovel?: boolean | null
	desdeEm: Date
}): string {
	return [
		`CPF ${cliente.cpf}`,
		cliente.telefone,
		rotuloDoEstadoCivil(cliente.estadoCivil),
		rotuloDoPrimeiroImovel(cliente.primeiroImovel),
		`cliente desde ${data(cliente.desdeEm)}`,
	]
		.filter(Boolean)
		.join('  ·  ')
}
