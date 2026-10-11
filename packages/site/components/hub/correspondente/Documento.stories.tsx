import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { ComPdf } from '../Visualizador.stories'
import { NAVBAR_DO_CORRESPONDENTE } from './conectadas/navbar'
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

/** Uma foto do celular, como chega pelo WhatsApp: fundo claro e texto, para ver zoom e giro. */
const FOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#f4f1ea"/><text x="40" y="80" font-size="32" font-family="sans-serif">Conta de energia</text><text x="40" y="140" font-size="20" font-family="sans-serif">Rua das Trincheiras, 120 · João Pessoa</text></svg>',
)}`

/** O arquivo de verdade: imagem, com zoom e giro. Fora da régua — o pen mostra a folha esquemática. */
export const ComImagem: StoryObj<typeof Documento> = {
	args: {
		...base,
		nomeArquivo: 'conta-de-luz.jpg',
		arquivo: { estado: 'pronto', url: FOTO, como: 'imagem' },
	},
}

/** C03 a 390 px: o download para o banco continua com a marca d'água do correspondente. */
export const ComPdfNoCelular: StoryObj<typeof Documento> = {
	parameters: { fidelity: { pen: 'CrnpO', kind: 'screens' } },
	args: {
		...base,
		arquivo: ComPdf.args?.arquivo,
	},
}

export const ArquivoIndisponivel: StoryObj<typeof Documento> = {
	args: { ...base, arquivo: { estado: 'erro', mensagem: 'O arquivo não está mais no armazenamento.' } },
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.C03} navbar={{ ...NAVBAR_DO_CORRESPONDENTE, iniciais: 'RC' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof Documento> = {
	args: Padrao.args,
	parameters: { movimento: true },
}
