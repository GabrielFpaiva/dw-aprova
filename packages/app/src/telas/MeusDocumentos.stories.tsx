import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ItemDosMeusDocumentos } from '../api/tipos'
import { Botao } from '../ui/Botao'
import { MeusDocumentos } from './MeusDocumentos'

const meta: Meta<typeof MeusDocumentos> = {
	title: 'Compra/20.1 · Meus documentos',
	component: MeusDocumentos,
	args: {
		aoVoltar: () => {},
		envio: (_item, rotulo) => <Botao tamanho="pequeno">{rotulo}</Botao>,
		contato: { rotulo: 'Falar com o corretor', link: 'https://wa.me/5583999124477' },
	},
}
export default meta

const EM_REVISAO_E_APROVADO: ItemDosMeusDocumentos[] = [
	{ tipo: 'CONTRACHEQUE', situacao: 'EM_REVISAO', documentoId: 'd3', enviaPeloApp: true },
	{ tipo: 'CONTRACHEQUE', situacao: 'APROVADO', documentoId: 'd4', enviaPeloApp: true },
]
const FALTA_O_EXTRATO: ItemDosMeusDocumentos = {
	tipo: 'EXTRATO_BANCARIO',
	situacao: 'FALTA',
	documentoId: null,
	enviaPeloApp: true,
}

/** Os quatro estados do pen: falta, devolvido, em revisão e aprovado. */
export const Padrao: StoryObj<typeof MeusDocumentos> = {
	parameters: { fidelity: { pen: 't31Doc' } },
	args: {
		itens: [
			FALTA_O_EXTRATO,
			{ tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'DEVOLVIDO', documentoId: 'd2', enviaPeloApp: true },
			...EM_REVISAO_E_APROVADO,
		],
	},
}

/** Task 106 (D): a jornada sem estado civil e com a chave pede ele no topo, antes dos cartões (`ya6Df`). */
export const FaltaOEstadoCivil: StoryObj<typeof MeusDocumentos> = {
	parameters: { fidelity: { pen: 'ya6Df' } },
	args: {
		...Padrao.args,
		estadoCivil: { valor: null, aoMudar: () => {}, aoSalvar: () => {} },
	},
}

/** A identidade devolvida volta pelo corretor (ruling I8): sem "Enviar de novo". */
export const IdentidadePeloCorretor: StoryObj<typeof MeusDocumentos> = {
	parameters: { fidelity: { pen: 'oIOwy' } },
	args: {
		itens: [
			FALTA_O_EXTRATO,
			{ tipo: 'RG_CPF', situacao: 'DEVOLVIDO', documentoId: 'd2', enviaPeloApp: false },
			...EM_REVISAO_E_APROVADO,
		],
	},
}

/** Task 119 (C): sem negociação, a 20.1 só consulta a pré-aprovação; o devolvido reenvia por lá (`Z7P4x`). */
export const Consulta: StoryObj<typeof MeusDocumentos> = {
	parameters: { fidelity: { pen: 'Z7P4x' } },
	args: {
		consulta: { aoReenviar: () => {} },
		itens: [
			{ tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'DEVOLVIDO', documentoId: 'd2', enviaPeloApp: false },
			{ tipo: 'CONTRACHEQUE', situacao: 'EM_REVISAO', documentoId: 'd3', enviaPeloApp: false },
			{ tipo: 'CONTRACHEQUE', situacao: 'APROVADO', documentoId: 'd4', enviaPeloApp: false },
		],
	},
}

/** A consulta com a jornada fora de uma tela de reenvio: o devolvido diz que o corretor combina, sem botão. */
export const ConsultaSemReenvio: StoryObj<typeof MeusDocumentos> = {
	args: { ...Consulta.args, consulta: {} },
}

/** Depois da #297 (task 105), a segunda leva pede a certidão e o FGTS: a tela só lê o tipo que vem. */
export const CertidaoEFgts: StoryObj<typeof MeusDocumentos> = {
	args: {
		itens: [
			{ tipo: 'CERTIDAO_NASCIMENTO', situacao: 'FALTA', documentoId: null, enviaPeloApp: true },
			{ tipo: 'FGTS', situacao: 'EM_REVISAO', documentoId: 'd5', enviaPeloApp: true },
		],
	},
}

export const Vazia: StoryObj<typeof MeusDocumentos> = { args: { itens: [] } }
export const Carregando: StoryObj<typeof MeusDocumentos> = { args: { itens: undefined } }
