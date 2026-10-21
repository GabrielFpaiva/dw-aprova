import type { Meta, StoryObj } from '@storybook/react-vite'
import { DocumentosDaRenda } from './DocumentosDaRenda'

const meta: Meta<typeof DocumentosDaRenda> = {
	title: 'Pré-aprovação/05C e 05D · Documentos da renda',
	component: DocumentosDaRenda,
	args: { aoEnviar: () => {}, aoContinuar: () => {}, aoVoltar: () => {} },
}
export default meta

/** 05C com o mais recente enviado: "2 de 4" (a identidade, um contracheque). */
export const Contracheques: StoryObj<typeof DocumentosDaRenda> = {
	args: {
		tipo: 'CONTRACHEQUE',
		vagas: [
			{ nome: 'Contracheque mais recente', enviado: true },
			{ nome: 'Contracheque anterior', enviado: false },
		],
		progresso: { enviados: 2, total: 4 },
	},
	parameters: { fidelity: { pen: 'p1ToRR' } },
}
export const Extrato: StoryObj<typeof DocumentosDaRenda> = {
	args: {
		tipo: 'EXTRATO_BANCARIO',
		vagas: [{ nome: 'Extrato bancário', enviado: false }],
		progresso: { enviados: 1, total: 3 },
	},
	parameters: { fidelity: { pen: 'IqsYK' } },
}
export const Enviando: StoryObj<typeof DocumentosDaRenda> = {
	args: { ...Contracheques.args, enviando: 1 },
}
export const Completos: StoryObj<typeof DocumentosDaRenda> = {
	args: {
		tipo: 'CONTRACHEQUE',
		vagas: [
			{ nome: 'Contracheque mais recente', enviado: true },
			{ nome: 'Contracheque anterior', enviado: true },
		],
		progresso: { enviados: 3, total: 4 },
	},
}
export const ComErro: StoryObj<typeof DocumentosDaRenda> = {
	args: { ...Contracheques.args, erro: 'O arquivo passa do limite de 10 MB. Envie um menor.' },
}
