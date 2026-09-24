import type { EtapaCliente } from '@/components/hub/etapas'

/**
 * Se a B16 leva à B07. O `IniciarNegociacao` só aceita interesse em `UNIDADE_ESCOLHIDA`, e a etapa
 * da carteira só é `UNIDADE_ESCOLHIDA` quando não há negociação viva e o interesse vivo mais
 * recente já tem a unidade escolhida.
 */
export function ofereceAbrirNegociacao(etapa: EtapaCliente): boolean {
	return etapa === 'UNIDADE_ESCOLHIDA'
}
