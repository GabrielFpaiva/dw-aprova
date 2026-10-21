import type { Meta, StoryObj } from '@storybook/react-vite'
import type { Jornada } from '../api/tipos'
import { linhasDoResumo } from '../lib/passos'
import { ResumoDosDocumentos } from './ResumoDosDocumentos'

const jornada = (p: Partial<Jornada>): Jornada =>
	({
		estado: 'DOCUMENTOS_PENDENTES',
		telaAtual: '05C-documentos-clt',
		tipoRenda: 'FORMAL',
		documentosEnviados: 2,
		documentosExigidos: 2,
		comprovanteEnviado: true,
		devolvidos: [],
		faltamDaRenda: [],
		...p,
	}) as Jornada

const meta: Meta<typeof ResumoDosDocumentos> = {
	title: 'Pré-aprovação/05F · Tudo pronto',
	component: ResumoDosDocumentos,
	args: { aoMandar: () => {}, aoVoltar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof ResumoDosDocumentos> = {
	args: { linhas: linhasDoResumo(jornada({})), progresso: { enviados: 4, total: 4 } },
	parameters: { fidelity: { pen: 'IZFI6' } },
}
export const SemCarteira: StoryObj<typeof ResumoDosDocumentos> = {
	args: {
		linhas: linhasDoResumo(jornada({ tipoRenda: 'INFORMAL', documentosEnviados: 0, documentosExigidos: 1 })),
		progresso: { enviados: 3, total: 3 },
	},
	parameters: { fidelity: { pen: 'toWmL' } },
}
export const Mandando: StoryObj<typeof ResumoDosDocumentos> = { args: { ...Padrao.args, ocupado: true } }
export const ComErro: StoryObj<typeof ResumoDosDocumentos> = {
	args: { ...Padrao.args, erro: 'Sem conexão. Confira a internet e tente de novo.' },
}
