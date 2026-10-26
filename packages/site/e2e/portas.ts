/**
 * A porta do e2e do site, por `PLAYWRIGHT_PORT` (padrão 3100): cada frente usa a sua, sem um derrubar o servidor do
 * outro. O storybook do e2e fica duas portas acima (`PORTAS.storybook`).
 */

/** `NEXT_PUBLIC_API_URL` e o `page.route` dos specs: o site na mesma porta teria a própria navegação interceptada. */
const PORTA_DA_API_DE_MENTIRA = 3101

export function lerPorta(valor: string | undefined): number {
	if (valor === undefined || valor === '') return 3100
	if (/^\d+$/.test(valor)) {
		const porta = Number(valor)
		if (porta === PORTA_DA_API_DE_MENTIRA) {
			throw new Error(`PLAYWRIGHT_PORT inválida: "${valor}" (é a porta da API de mentira dos specs)`)
		}
		if (porta >= 1024 && porta <= 65533) return porta
	}
	throw new Error(`PLAYWRIGHT_PORT inválida: "${valor}" (um inteiro entre 1024 e 65533)`)
}

/** Com a variável definida o servidor nunca é reaproveitado: a porta é da frente, não de quem já estiver nela. */
export const PORTA_DEFINIDA = (process.env.PLAYWRIGHT_PORT ?? '') !== ''

const site = lerPorta(process.env.PLAYWRIGHT_PORT)

export const PORTAS = { site, storybook: site + 2 } as const
