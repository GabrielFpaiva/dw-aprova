import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { IMOVEIS } from '@/lib/conteudo'
import { AcessoAoApp } from './AcessoAoApp'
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

// O hero saiu da régua com a abertura de foto (07/10): os nós xwuy2/u3RRn ainda desenham o céu e
// o prédio, e voltam quando o pen for redesenhado. A story fica para ver o estado parado.
export const SecaoHero: StoryObj = {
	render: () => (
		<ComBarra tom="escuro">
			<Hero movimento={false} />
		</ComBarra>
	),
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

// sem nó no pen: a seção entrou em 04/12, depois do desenho da home
export const SecaoApp: StoryObj = { render: () => <AcessoAoApp /> }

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
