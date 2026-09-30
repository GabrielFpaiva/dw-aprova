import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { LeadsParaRecuperar, type LeadsParaRecuperarProps } from './Leads'
import { NAVBAR_DO_GERENTE } from './navbar'

/**
 * A02 do Gerente (task 53). Sem `parameters.fidelity`: o nó lQNyh saiu do `dw-hub.pen` com o admin, e a
 * tela segue a última versão dele (`5727a11d`), lida à mão — ver a spec da task 53.
 */
const meta: Meta<typeof LeadsParaRecuperar> = {
	title: 'Hub/Gerente/A02 Leads para recuperar',
	component: LeadsParaRecuperar,
	parameters: { layout: 'fullscreen' },
}
export default meta

const CORRETORES = [
	{ id: '', rotulo: 'Todos os corretores' },
	{ id: 'c1', rotulo: 'Camila Rocha' },
	{ id: 'c2', rotulo: 'Diego Barros' },
	{ id: 'c3', rotulo: 'Marina Souza' },
	{ id: 'c4', rotulo: 'Paulo Nunes' },
]

const padrao: LeadsParaRecuperarProps = {
	iniciais: 'GP',
	naFila: { valor: 34, detalhe: '8 novos esta semana' },
	contatoPendente: { valor: 12, detalhe: '4 vencendo o prazo' },
	recuperadosNoMes: { valor: 19, detalhe: '56% dos contatados' },
	contagem: {
		TODOS: 34,
		NOVO: 8,
		CONTATO_PENDENTE: 12,
		CONTATO_REALIZADO: 7,
		EM_AVALIACAO: 4,
		RECUPERADO: 3,
	},
	abaAtiva: 'TODOS',
	corretores: CORRETORES,
	corretorEscolhido: 'Todos os corretores',
	busca: '',
	subtituloDaFila: 'Vencendo o prazo de 2 dias primeiro, depois o mais antigo',
	vazio: 'Nenhum lead na fila.',
	leads: [
		{
			id: '1',
			nome: 'Ana Paula Moreira',
			href: '/dwhub/clientes/1',
			cpf: '•••.318.•••-••',
			motivo: '—',
			corretor: 'Camila Rocha',
			espera: '6 d',
			estado: 'CONTATO_PENDENTE',
			vencendoOPrazo: true,
		},
		{
			id: '2',
			nome: 'Roberto Nunes Filho',
			href: '/dwhub/clientes/2',
			cpf: '•••.702.•••-••',
			motivo: '—',
			corretor: 'Diego Barros',
			espera: '3 d',
			estado: 'CONTATO_PENDENTE',
			vencendoOPrazo: true,
		},
		{
			id: '3',
			nome: 'Marcos Vinícius Dias',
			href: '/dwhub/clientes/3',
			cpf: '•••.889.•••-••',
			motivo: '—',
			corretor: 'Paulo Nunes',
			espera: '9 d',
			estado: 'EM_AVALIACAO',
			vencendoOPrazo: false,
		},
		{
			id: '4',
			nome: 'Juliana Prado',
			href: '/dwhub/clientes/4',
			cpf: '•••.033.•••-••',
			motivo: '—',
			corretor: 'Camila Rocha',
			espera: '4 d',
			estado: 'NOVO',
			vencendoOPrazo: false,
		},
		{
			id: '5',
			nome: 'Sandra Lima',
			href: '/dwhub/clientes/5',
			cpf: '•••.145.•••-••',
			motivo: '—',
			corretor: 'Marina Souza',
			espera: '1 d',
			estado: 'CONTATO_PENDENTE',
			vencendoOPrazo: false,
		},
		{
			id: '6',
			nome: 'Carlos Henrique Lima',
			href: '/dwhub/clientes/6',
			cpf: '•••.410.•••-••',
			motivo: '—',
			corretor: 'Diego Barros',
			espera: '4 h',
			estado: 'RECUPERADO',
			vencendoOPrazo: false,
		},
	],
}

export const Padrao: StoryObj<typeof LeadsParaRecuperar> = { args: padrao }

/** O seletor num corretor: lista, abas e indicadores ficam no recorte dele. */
export const FiltradoPorCorretor: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...padrao,
		corretorEscolhido: 'Camila Rocha',
		naFila: { valor: 2, detalhe: '1 novo esta semana' },
		contatoPendente: { valor: 1, detalhe: '1 vencendo o prazo' },
		recuperadosNoMes: { valor: 0, detalhe: '0% dos contatados' },
		contagem: {
			TODOS: 2,
			NOVO: 1,
			CONTATO_PENDENTE: 1,
			CONTATO_REALIZADO: 0,
			EM_AVALIACAO: 0,
			RECUPERADO: 0,
		},
		leads: padrao.leads.filter(l => l.corretor === 'Camila Rocha'),
	},
}

/** Ninguém para recuperar: a frase no lugar das linhas. */
export const Vazia: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...padrao,
		naFila: { valor: 0, detalhe: '0 novos esta semana' },
		contatoPendente: { valor: 0, detalhe: '0 vencendo o prazo' },
		recuperadosNoMes: { valor: 0, detalhe: '0% dos contatados' },
		contagem: {
			TODOS: 0,
			NOVO: 0,
			CONTATO_PENDENTE: 0,
			CONTATO_REALIZADO: 0,
			EM_AVALIACAO: 0,
			RECUPERADO: 0,
		},
		leads: [],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela
			forma={ESQUELETO_DA_TELA.A02}
			navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais: 'GP' }}
		/>
	),
}

/** A leitura falhou: o erro com o "Tentar de novo". */
export const Erro = {
	render: () => (
		<EstadoDaTela
			forma={ESQUELETO_DA_TELA.A02}
			navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais: 'GP' }}
			erro={new Error('Falha de rede')}
		/>
	),
}
