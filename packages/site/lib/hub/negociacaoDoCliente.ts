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
