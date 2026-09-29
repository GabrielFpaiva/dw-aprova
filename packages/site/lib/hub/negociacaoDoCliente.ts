import type { EtapaCliente } from '@/components/hub/etapas'

const ANTES_DA_ESCOLHA: ReadonlySet<EtapaCliente> = new Set([
	'SEM_NEGOCIACAO',
	'INTERESSE_RECEBIDO',
	'VISITA_AGENDADA',
])

/**
 * Para onde o "Abrir negociação" da B16 leva, ou `null` quando já há negociação viva.
 *
 * Com a unidade escolhida, a B07 confirma o interesse que já existe. Antes disso (teste de 28/09),
 * a B10 abre em modo de escolha: o corretor escolhe a unidade e a negociação abre num passo
 * (`POST /negociacoes/direta`), sem passar pelo funil.
 */
export function destinoDeAbrirNegociacao(etapa: EtapaCliente, clienteId: string): string | null {
	if (etapa === 'UNIDADE_ESCOLHIDA') return `/dwhub/negociacoes/nova?cliente=${clienteId}`
	if (ANTES_DA_ESCOLHA.has(etapa)) return `/dwhub/imoveis?cliente=${clienteId}&abrir=1`
	return null
}

/**
 * Para onde o "Registrar interesse" da B16 leva (task 17), ou `null` com negociação viva: aí a
 * unidade já está bloqueada para o cliente e um interesse a mais não leva a lugar nenhum. A B10 abre
 * em modo de escolha e o `POST /clientes/:id/interesses` registra pela carteira do corretor.
 */
export function destinoDeRegistrarInteresse(etapa: EtapaCliente, clienteId: string): string | null {
	if (etapa === 'UNIDADE_ESCOLHIDA' || ANTES_DA_ESCOLHA.has(etapa))
		return `/dwhub/imoveis?cliente=${clienteId}`
	return null
}

/** Registrado o interesse na B10, a volta é ao cliente, onde ele aparece (jornada, unidade e aba). */
export function destinoDepoisDoInteresse(clienteId: string): string {
	return `/dwhub/clientes/${clienteId}`
}

/** A leitura do detalhe do cliente (A04/B16), a chave do `useLeitura` dele. */
export function caminhoDoCliente(clienteId: string): string {
	return `/hub/admin/clientes/${clienteId}`
}

/** A leitura da aba de interesses do cliente. */
export function caminhoDosInteressesDoCliente(clienteId: string): string {
	return `${caminhoDoCliente(clienteId)}/interesses`
}

/** O que reler antes de voltar ao cliente com o interesse registrado: ele aparece nas duas. */
export function leiturasDepoisDoInteresse(clienteId: string): string[] {
	return [caminhoDoCliente(clienteId), caminhoDosInteressesDoCliente(clienteId)]
}
