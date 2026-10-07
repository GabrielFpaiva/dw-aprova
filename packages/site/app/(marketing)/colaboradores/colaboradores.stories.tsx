import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { CapaColaboradores } from '@/components/colaboradores/CapaColaboradores'
import { Perfis } from '@/components/colaboradores/Perfis'
import { Trilha } from '@/components/colaboradores/Trilha'
import { ComBarra } from '@/components/landing/ComBarra'

// Uma story por seção do pen L04 (1440 e 390). A trilha sai no estado sem JavaScript do quadro:
// todos os marcos acesos (o Mapa só liga o modo animado depois de montar, e a régua não rola).
const meta: Meta = {
	title: 'Landing/Colaboradores',
	parameters: { layout: 'fullscreen', nextjs: { navigation: { pathname: '/colaboradores' } } },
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
		<CapaColaboradores />
	</ComBarra>
)

export const Capa: StoryObj = { render: capa, parameters: { fidelity: { pen: 'PYbga', kind: 'screens' } } }
export const CapaCelular: StoryObj = {
	render: capa,
	parameters: { fidelity: { pen: 'e6ljU', kind: 'screens' } },
}
export const SecaoTrilha: StoryObj = {
	render: () => <Trilha movimento={false} />,
	parameters: { fidelity: { pen: 'NsZ93', kind: 'screens' } },
}
export const SecaoTrilhaCelular: StoryObj = {
	render: () => <Trilha movimento={false} />,
	parameters: { fidelity: { pen: 'yNMjh', kind: 'screens' } },
}
export const SecaoPerfis: StoryObj = {
	render: () => <Perfis />,
	parameters: { fidelity: { pen: 'fl21O', kind: 'screens' } },
}
export const SecaoPerfisCelular: StoryObj = {
	render: () => <Perfis />,
	parameters: { fidelity: { pen: 'OGScq', kind: 'screens' } },
}
