import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_GERENTE } from './navbar'
import { RegrasOperacionais } from './RegrasOperacionais'

const meta: Meta<typeof RegrasOperacionais> = {
	title: 'Hub/Admin/G05 Regras operacionais',
	component: RegrasOperacionais,
	parameters: { layout: 'fullscreen' },
	args: {
		iniciais: 'GF',
		valores: {
			leadSemContatoDias: '2',
			processoParadoDias: '10',
			clienteSemContatoDias: '7',
			acessoAposFimDias: '30',
			limiteDeArquivoMb: '10',
		},
		fixos: { prazoExigenciaDias: 5 },
		distribuicao: {
			correspondenteAutomatico: true,
			corretorTrocaCorrespondente: false,
			leadSemCodigoNaFila: true,
			corretorLiberaLead: true,
		},
		podeSalvar: false,
	},
}
export default meta

type Story = StoryObj<typeof RegrasOperacionais>

export const G05: Story = {
	name: 'G05 · Regras operacionais',
	parameters: { fidelity: { pen: 'RbIGx', kind: 'screens' } },
}

export const G05Conflito: Story = {
	name: 'G05 · Alterada por outro administrador',
	args: {
		valores: {
			leadSemContatoDias: '2',
			processoParadoDias: '12',
			clienteSemContatoDias: '7',
			acessoAposFimDias: '30',
			limiteDeArquivoMb: '10',
		},
		podeSalvar: true,
		retorno: {
			tom: 'danger',
			texto: 'Gabriel Ferreira alterou as regras em 23/09 às 14:10. Confira e salve de novo.',
		},
	},
}

/**
 * Task 70: o percentual da comissão sobre o VGV. Fora do pen, que ainda não desenha o painel; por
 * isso sem `fidelity`, e a G05 acima segue medida como o pen a desenha.
 */
export const G05Comissao: Story = {
	name: 'G05 · Com o percentual da comissão',
	args: { comissao: { valor: '5,5' }, podeSalvar: true },
}

export const G05ComissaoInvalida: Story = {
	name: 'G05 · Percentual da comissão fora do intervalo',
	args: { comissao: { valor: '120', erro: 'Use de 0,01 a 100%, com até duas casas.' } },
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.G05} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
