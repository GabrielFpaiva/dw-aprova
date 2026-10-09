import type { ErroDoCampo } from '@/components/hub/gerente/NovoCliente'

/**
 * "É o primeiro imóvel?" (task 84, reunião de 08/10): obrigatório no cadastro do cliente pelo Hub (A14 e
 * "Novo lead" da B01). Só fica registrado e aparece no cabeçalho do cliente; não muda regra nenhuma.
 * No formulário o valor é `'SIM'`, `'NAO'` ou `''` (ainda não respondeu); a API recebe o booleano.
 */
export type RespostaDoPrimeiroImovel = 'SIM' | 'NAO'

export const OPCOES_DO_PRIMEIRO_IMOVEL: { valor: RespostaDoPrimeiroImovel; rotulo: string }[] = [
	{ valor: 'SIM', rotulo: 'Sim' },
	{ valor: 'NAO', rotulo: 'Não' },
]

export function erroDoPrimeiroImovel(valor: string): ErroDoCampo | undefined {
	if (!valor) return { mensagem: 'Responda se é o primeiro imóvel.', pendencia: 'Primeiro imóvel em branco' }
	if (valor !== 'SIM' && valor !== 'NAO')
		return { mensagem: 'Escolha uma das opções.', pendencia: 'Primeiro imóvel inválido' }
	return undefined
}

/** O booleano do `POST /clientes` e do `POST /leads/cadastro`. */
export function primeiroImovelDoPedido(valor: string): boolean {
	return valor === 'SIM'
}

/** Para o cabeçalho do cliente; nulo para quem não respondeu (todo cliente de antes da task 84). */
export function rotuloDoPrimeiroImovel(primeiro: boolean | null | undefined): string | null {
	if (primeiro === true) return 'Primeiro imóvel'
	if (primeiro === false) return 'Não é o primeiro imóvel'
	return null
}
