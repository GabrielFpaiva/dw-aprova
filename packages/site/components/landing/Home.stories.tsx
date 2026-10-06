import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { IMOVEIS } from '@/lib/conteudo'
import { Empreendimentos } from './Empreendimentos'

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
