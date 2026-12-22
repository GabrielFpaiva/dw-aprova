import { z } from 'zod'

/**
 * O que as telas da gerente leem para o "Avançar para…" e o "Voltar para…" (pedido da Jhulyenne, 21/12): os destinos
 * de cada direção, os que gravam o envio feito por fora (a data de agora e o protocolo opcional) e quem o forçar avisa de fato
 * (revisão da #441). A C02, a A06 e a A02 leem a mesma forma.
 */
export const DestinosDoForcarSchema = z.object({
	avancar: z.array(z.string()),
	voltar: z.array(z.string()),
	pedemEnvio: z.array(z.string()),
	avisados: z.array(z.enum(['CORRETOR', 'CORRESPONDENTE'])),
	/** Por que não há destino: a correção aberta com o corretor (segunda revisão da #441). Ausente sem bloqueio. */
	bloqueio: z.enum(['CORRECAO_EM_ABERTO']).optional(),
})
