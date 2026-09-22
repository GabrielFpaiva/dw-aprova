import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Documento, type DocumentoProps } from './Documento'

const meta: Meta<typeof Documento> = {
	title: 'Hub/Correspondente/C03 Documento em revisão',
	component: Documento,
	parameters: { layout: 'fullscreen' },
}
export default meta

const base: DocumentoProps = {
	iniciais: 'RC',
	titulo: 'Comprovante de residência',
	subtitulo: 'Ana Paula Santos · anexado por Marina Souza em 20/08 · 1,4 MB',
	nomeArquivo: 'comprovante-residencia.pdf',
	dados: [
		{ rotulo: 'Tipo', valor: 'Comprovante de residência' },
		{ rotulo: 'Origem', valor: 'WhatsApp · anexado por Marina Souza' },
		{ rotulo: 'Enviado em', valor: '20/08/2026 · 14:32' },
		{ rotulo: 'Tentativa', valor: '2ª · a 1ª foi devolvida em 19/08' },
	],
	podeDecidir: true,
	motivo: 'Documento ilegível na parte do endereço. Peça uma nova foto com boa luz.',
}

export const Padrao: StoryObj<typeof Documento> = {
	parameters: { fidelity: { pen: 'RB0YL', kind: 'screens' } },
	args: base,
}

/** C07 · o diálogo de download (LGPD) por cima da C03. */
export const BaixarDocumento: StoryObj<typeof Documento> = {
	name: 'C07 Baixar documento',
	parameters: { fidelity: { pen: 'EZdkb', kind: 'screens' } },
	args: {
		...base,
		download: {
			arquivo: 'comprovante-residencia.pdf · Ana Paula Santos',
			finalidade: 'ENVIAR_CAIXA',
			descricao: '',
			exemploDaMarca: 'Baixado por Rodrigo Caldas · CPF •••.712.•••-•• · 03/09/2026 09:51 · DW Hub',
		},
	},
}
