import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import './catalogo.css'
import { DialogoDoVisualizador } from './Visualizador'

const meta: Meta<typeof DialogoDoVisualizador> = {
	title: 'Hub/Corretor/B09 Abrir documento',
	component: DialogoDoVisualizador,
	parameters: { layout: 'fullscreen' },
}
export default meta

/** Uma foto do celular, para ver zoom e giro. Fora da régua: o pen não tem este diálogo. */
const FOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#f4f1ea"/><text x="40" y="80" font-size="32" font-family="sans-serif">Conta de energia</text></svg>',
)}`

export const ComImagem: StoryObj<typeof DialogoDoVisualizador> = {
	args: {
		titulo: 'Comprovante de residência',
		nomeArquivo: 'conta-de-luz.jpg',
		arquivo: { estado: 'pronto', url: FOTO, como: 'imagem' },
		aoFechar: () => {},
	},
}

export const Carregando: StoryObj<typeof DialogoDoVisualizador> = {
	args: { ...ComImagem.args, arquivo: { estado: 'carregando' } },
}

/**
 * Um PDF. No celular o leitor de PDF não aparece dentro da página (anexo B de 29/09, item 65): abaixo
 * de 900 px o visualizador troca o `iframe` pelo link para abrir o arquivo em outra aba.
 */
export const ComPdf: StoryObj<typeof DialogoDoVisualizador> = {
	args: {
		...ComImagem.args,
		titulo: 'Comprovante de renda',
		nomeArquivo: 'contracheque.pdf',
		arquivo: {
			estado: 'pronto',
			url: 'data:application/pdf;base64,JVBERi0xLjQKMSAwIG9iajw8L1R5cGUvQ2F0YWxvZy9QYWdlcyAyIDAgUj4+ZW5kb2JqCjIgMCBvYmo8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PmVuZG9iagozIDAgb2JqPDwvVHlwZS9QYWdlL1BhcmVudCAyIDAgUi9NZWRpYUJveFswIDAgMzAwIDQwMF0+PmVuZG9iagp0cmFpbGVyPDwvUm9vdCAxIDAgUj4+CiUlRU9GCg==',
			como: 'pdf',
		},
	},
}

/** B09 a 390 px: o PDF abre em outra aba, sem depender do leitor embutido do aparelho. */
export const ComPdfNoCelular: StoryObj<typeof DialogoDoVisualizador> = {
	parameters: { fidelity: { pen: 'Emr9e', kind: 'screens' } },
	args: ComPdf.args,
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof DialogoDoVisualizador> = {
	args: ComImagem.args,
	parameters: { movimento: true },
}
