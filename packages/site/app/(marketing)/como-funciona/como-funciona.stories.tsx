import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import {
	CapaComoFunciona,
	FechoComoFunciona,
	ModeloDaDw,
	PertoDeVoce,
	TresPassos,
} from '@/components/como-funciona/Storytelling'
import { ComBarra } from '@/components/landing/ComBarra'

// Uma story por seção do pen L03 (1440) e L03 390, como as da home: a régua fotografa o topo da
// tela no tamanho do quadro, e a página inteira mudaria de altura com qualquer quebra de linha.
const meta: Meta = {
	title: 'Landing/Como funciona',
	parameters: { layout: 'fullscreen', nextjs: { navigation: { pathname: '/como-funciona' } } },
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
		<CapaComoFunciona />
	</ComBarra>
)

export const Capa: StoryObj = { render: capa, parameters: { fidelity: { pen: 'hhLGR', kind: 'screens' } } }
export const CapaCelular: StoryObj = {
	render: capa,
	parameters: { fidelity: { pen: 'K5KH8', kind: 'screens' } },
}
export const Modelo: StoryObj = {
	render: () => <ModeloDaDw />,
	parameters: { fidelity: { pen: 'GPEIe', kind: 'screens' } },
}
export const ModeloCelular: StoryObj = {
	render: () => <ModeloDaDw />,
	parameters: { fidelity: { pen: 'kisVt', kind: 'screens' } },
}
export const Perto: StoryObj = {
	render: () => <PertoDeVoce />,
	parameters: { fidelity: { pen: 'X47CrL', kind: 'screens' } },
}
export const PertoCelular: StoryObj = {
	render: () => <PertoDeVoce />,
	parameters: { fidelity: { pen: 'E0qQQr', kind: 'screens' } },
}
export const Passos: StoryObj = {
	render: () => <TresPassos />,
	parameters: { fidelity: { pen: 'CwEw3', kind: 'screens' } },
}
export const PassosCelular: StoryObj = {
	render: () => <TresPassos />,
	parameters: { fidelity: { pen: 'aqBlg', kind: 'screens' } },
}
export const Fecho: StoryObj = {
	render: () => <FechoComoFunciona />,
	parameters: { fidelity: { pen: 'sZam0', kind: 'screens' } },
}
export const FechoCelular: StoryObj = {
	render: () => <FechoComoFunciona />,
	parameters: { fidelity: { pen: 'u5s5V8', kind: 'screens' } },
}
