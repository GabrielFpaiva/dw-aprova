import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ItemDaVitrine } from '../api/tipos'
import { Explorar } from './Explorar'
import predio from './fotos-de-exemplo/predio.jpg'

const item = (nome: string, bairro: string, metragem: number, fotos = [predio]): ItemDaVitrine => ({
	id: nome,
	nome,
	bairro,
	cidade: 'João Pessoa',
	uf: 'PB',
	fotos,
	quartos: { de: 2, ate: 2 },
	metragem: { de: metragem, ate: metragem },
})

/** Os três do pen e mais quinze, para a contagem "18 imóveis" sair da lista, como no app. */
const VITRINE: ItemDaVitrine[] = [
	item('Residencial Jardim Sul', 'Mangabeira', 45),
	item('Recanto Verde', 'Geisel', 46),
	item('Alto do Mangueiral', 'Mangabeira', 42),
	...Array.from({ length: 15 }, (_, i) => item(`Residencial ${i + 4}`, 'Bancários', 48)),
]

const meta: Meta<typeof Explorar> = {
	title: 'Explorar/13 · Explorar',
	component: Explorar,
	args: { itens: VITRINE, busca: '', aoBuscar: () => {}, faixa: null, aoAbrir: () => {}, aoIrPara: () => {} },
	/** A barra de status do quadro é pintada com o topo, como no pen. */
	parameters: { fundoDaBarraDeStatus: 'bg-green-soft' },
}
export default meta

export const Padrao: StoryObj<typeof Explorar> = { parameters: { fidelity: { pen: 'm4I76' } } }
export const ComAviso: StoryObj<typeof Explorar> = {
	args: { faixa: 'IDENTIDADE_EM_BREVE' },
	parameters: { fidelity: { pen: 'b5q7L' } },
}
/** Com a Didit ligada, o explorar aberto pela seta das telas 04 (ruling do coordenador, 20/10). */
export const ConfirmeAIdentidade: StoryObj<typeof Explorar> = {
	args: { faixa: 'CONFIRME_A_IDENTIDADE', aoAgirNaFaixa: () => {} },
	parameters: { fidelity: { pen: 'pTiTg' } },
}
export const ContinueAPreAprovacao: StoryObj<typeof Explorar> = {
	args: { faixa: 'CONTINUE_A_PREAPROVACAO', aoAgirNaFaixa: () => {} },
	parameters: { fidelity: { pen: 't29Pre' } },
}
export const EmAnalise: StoryObj<typeof Explorar> = {
	args: { faixa: 'EM_ANALISE' },
	parameters: { fidelity: { pen: 'c3IGs' } },
}
export const Recusada: StoryObj<typeof Explorar> = {
	args: { faixa: 'RECUSADA', aoAgirNaFaixa: () => {} },
	parameters: { fidelity: { pen: 'hD8oM' } },
}
export const BuscaSemResultado: StoryObj<typeof Explorar> = { args: { busca: 'Cabo Branco' } }
export const VitrineVazia: StoryObj<typeof Explorar> = { args: { itens: [] } }
export const Carregando: StoryObj<typeof Explorar> = { args: { itens: undefined } }
/** Sem foto e com uma foto que não abre: o bloco `ph-warm` no lugar, nunca o quadro em branco. */
export const SemFoto: StoryObj<typeof Explorar> = {
	args: {
		itens: [
			{ ...item('Sem foto', 'Geisel', 46, []), quartos: null, metragem: null },
			item('Foto quebrada', 'Mangabeira', 45, ['https://exemplo.invalido/foto.jpg']),
		],
	},
}
