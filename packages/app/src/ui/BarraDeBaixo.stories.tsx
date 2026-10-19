import type { Meta, StoryObj } from '@storybook/react-vite'
import { BarraDeBaixo } from './BarraDeBaixo'

const meta: Meta<typeof BarraDeBaixo> = {
	title: 'Explorar/C2 · Tab Bar — só Explorar',
	component: BarraDeBaixo,
}
export default meta

/**
 * O componente do pen (390 × 108) fora do quadro. Vai medido como tela (o `kind` padrão): o portão do `--group` só
 * conta story de tela, e a captura de tela é o canto do tamanho do alvo, o que dá o mesmo recorte.
 */
export const Padrao: StoryObj<typeof BarraDeBaixo> = {
	parameters: { quadro: false, fidelity: { pen: 'i0RHZW' } },
	render: () => (
		<div className="w-97.5">
			<BarraDeBaixo />
		</div>
	),
}
