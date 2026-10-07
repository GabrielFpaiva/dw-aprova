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

// A régua fotografa o estado inicial: sem movimento o trilho tem uma tela (o quadro do pen,
// 1440×960 e 390×600) e nada fica preso. O `movimento={false}` fixa isso sem depender do
// `?motion` nem do movimento reduzido da máquina que roda a régua.
// A barra fica por cima do hero, sem fundo, como no quadro do pen (L01/L02 cortados em 960 e 656).
export const SecaoHero: StoryObj = {
	render: () => (
		<ComBarra>
			<Hero movimento={false} />
		</ComBarra>
	),
	parameters: { fidelity: { pen: 'xwuy2', kind: 'screens' } },
}

export const SecaoHeroCelular: StoryObj = {
	render: () => (
		<ComBarra>
			<Hero movimento={false} />
		</ComBarra>
	),
	parameters: { fidelity: { pen: 'u3RRn', kind: 'screens' } },
}

// Fora da régua: o hero com a abertura ligada, para ver o trilho rolando no Storybook.
export const SecaoHeroComMovimento: StoryObj = {
	render: () => (
		<>
			<Hero movimento />
			<div style={{ height: '100dvh' }} />
		</>
	),
	parameters: { movimento: true },
}

export const SecaoPorQue: StoryObj = {
	render: () => <PorQue />,
	parameters: { fidelity: { pen: 'xDGPq', kind: 'screens' } },
}

export const SecaoPorQueCelular: StoryObj = {
	render: () => <PorQue />,
	parameters: { fidelity: { pen: 'CEAQA', kind: 'screens' } },
}

// O pen (L01.4/L02.4) só desenha os selos do primeiro card; o dado da régua segue o desenho.
// Achado contra o pen: os outros dois cards têm selos no conteúdo e ficam sem eles no frame.
const COMO_NO_PEN = IMOVEIS.map((imovel, i) => (i === 0 ? imovel : { ...imovel, selos: [] }))

export const SecaoEmpreendimentos: StoryObj = {
	render: () => <Empreendimentos imoveis={COMO_NO_PEN} />,
	parameters: { fidelity: { pen: 'yiW3S', kind: 'screens' } },
}

export const SecaoEmpreendimentosCelular: StoryObj = {
	render: () => <Empreendimentos imoveis={COMO_NO_PEN} />,
	parameters: { fidelity: { pen: 'GLhJl', kind: 'screens' } },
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
