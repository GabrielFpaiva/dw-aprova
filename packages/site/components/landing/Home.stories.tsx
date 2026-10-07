import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { IMOVEIS } from '@/lib/conteudo'
import { ComBarra } from './ComBarra'
import { Depoimentos } from './Depoimentos'
import { DuvidasDaHome } from './DuvidasDaHome'
import { Empreendimentos } from './Empreendimentos'
import { Fecho } from './Fecho'
import { Hero } from './Hero'
import { Passos } from './Passos'
import { PorQue } from './PorQue'
import { QuemAtende } from './QuemAtende'

// A página embrulha tudo em `<main className="lp">` (fundo branco); a story precisa do mesmo chão.
const meta: Meta = {
	title: 'Landing/Home',
	parameters: { layout: 'fullscreen' },
	decorators: [
		Story => (
			<main className="lp">
				<Story />
			</main>
		),
	],
}
export default meta

// PROTÓTIPO DE MOVIMENTO (07/10): hero, Por que a DW e Empreendimentos saíram da régua até o pen
// ser redesenhado depois da aprovação (os nós xwuy2/u3RRn, xDGPq/CEAQA e yiW3S/GLhJl). As
// stories ficam para ver o estado parado.
export const SecaoHero: StoryObj = {
	render: () => (
		<ComBarra tom="escuro">
			<Hero movimento={false} />
		</ComBarra>
	),
}

export const SecaoPorQue: StoryObj = {
	render: () => <PorQue />,
}

export const SecaoEmpreendimentos: StoryObj = {
	render: () => <Empreendimentos imoveis={IMOVEIS} />,
}

export const SecaoPassos: StoryObj = {
	render: () => <Passos />,
	parameters: { fidelity: { pen: 'uR3r7', kind: 'screens' } },
}

export const SecaoPassosCelular: StoryObj = {
	render: () => <Passos />,
	parameters: { fidelity: { pen: 'GsJ51', kind: 'screens' } },
}

export const SecaoQuemAtende: StoryObj = {
	render: () => <QuemAtende />,
	parameters: { fidelity: { pen: 'F7bTn', kind: 'screens' } },
}

export const SecaoQuemAtendeCelular: StoryObj = {
	render: () => <QuemAtende />,
	parameters: { fidelity: { pen: 'b30oAu', kind: 'screens' } },
}

// Review Focus 1 e 4: sem parcela e com nome longo. Fora da régua (sem `fidelity`).
export const SemParcelaENomeLongo: StoryObj = {
	render: () => (
		<Empreendimentos
			imoveis={[
				{ ...IMOVEIS[0], parcela: null, situacao: null },
				{ ...IMOVEIS[1], nome: 'Residencial Parque das Árvores do Valentina de Figueiredo' },
				IMOVEIS[2],
			]}
		/>
	),
}

export const SecaoDepoimentos: StoryObj = {
	render: () => <Depoimentos />,
	parameters: { fidelity: { pen: 'iEYZO', kind: 'screens' } },
}

export const SecaoDepoimentosCelular: StoryObj = {
	render: () => <Depoimentos />,
	parameters: { fidelity: { pen: 'vHVOG', kind: 'screens' } },
}

export const SecaoDuvidas: StoryObj = {
	render: () => <DuvidasDaHome />,
	parameters: { fidelity: { pen: 'YMx5j', kind: 'screens' } },
}

export const SecaoDuvidasCelular: StoryObj = {
	render: () => <DuvidasDaHome />,
	parameters: { fidelity: { pen: 'e2TmP', kind: 'screens' } },
}

export const SecaoFecho: StoryObj = {
	render: () => <Fecho />,
	parameters: { fidelity: { pen: 'e1YBC', kind: 'screens' } },
}

export const SecaoFechoCelular: StoryObj = {
	render: () => <Fecho />,
	parameters: { fidelity: { pen: 'xFqwx', kind: 'screens' } },
}
