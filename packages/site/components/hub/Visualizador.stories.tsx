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
