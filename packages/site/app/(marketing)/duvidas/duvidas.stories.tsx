import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { CapaDuvidas, FechoDuvidas, Perguntas } from '@/components/duvidas/Duvidas'
import { ComBarra } from '@/components/landing/ComBarra'

// Uma story por seção do pen L05 (1440 e 390).
const meta: Meta = {
	title: 'Landing/Dúvidas',
	parameters: { layout: 'fullscreen', nextjs: { navigation: { pathname: '/duvidas' } } },
	decorators: [
		Story => (
			<main className="lp lp-interna">
				<Story />
			</main>
		),
	],
}
export default meta

const capa = () => (
	<ComBarra tom="escuro">
		<CapaDuvidas />
	</ComBarra>
)

export const Capa: StoryObj = { render: capa, parameters: { fidelity: { pen: 'WX27E', kind: 'screens' } } }
export const CapaCelular: StoryObj = {
	render: capa,
	parameters: { fidelity: { pen: 'mu8NR', kind: 'screens' } },
}
export const SecaoPerguntas: StoryObj = {
	render: () => <Perguntas />,
	parameters: { fidelity: { pen: 'C1S9z', kind: 'screens' } },
}
export const SecaoPerguntasCelular: StoryObj = {
	render: () => <Perguntas />,
	parameters: { fidelity: { pen: 'zYg6j', kind: 'screens' } },
}
export const Fecho: StoryObj = {
	render: () => <FechoDuvidas />,
	parameters: { fidelity: { pen: 'p3dp9', kind: 'screens' } },
}
export const FechoCelular: StoryObj = {
	render: () => <FechoDuvidas />,
	parameters: { fidelity: { pen: 'PB5kr', kind: 'screens' } },
}
