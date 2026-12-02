import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { corretoresDoEnvio } from '@/lib/hub/envioDoLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { comTodos } from '@/lib/hub/filtrosNaUrl'
import {
	ATRIBUICOES_DA_FILA,
	CREDITOS_DA_FILA,
	ORIGENS_DA_FILA,
	TRIAGENS_DA_FILA,
} from '@/lib/hub/leadsDoGerente'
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
	// o prazo de contato da G05: as duas linhas vencendo dizem "prazo era 2 d"
	prazoDeContatoDias: 2,
	vazio: 'Nenhum lead na fila.',
	leads: [
		{
			id: '1',
			nome: 'Ana Paula Moreira',
			href: '/dwhub/clientes/1',
			cpf: '•••.318.•••-••',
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
			corretor: 'Diego Barros',
			triagem: { rotulo: 'Pendente', tom: 'warn', descricao: 'Dívida pequena no cartão, quer quitar' },
			espera: '3 d',
			estado: 'CONTATO_PENDENTE',
			vencendoOPrazo: true,
		},
		{
			id: '3',
			nome: 'Marcos Vinícius Dias',
			href: '/dwhub/clientes/3',
			cpf: '•••.889.•••-••',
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
			corretor: 'Camila Rocha',
			delegadaA: 'Rodrigo Caldas',
			espera: '4 d',
			estado: 'NOVO',
			vencendoOPrazo: false,
		},
		{
			id: '7',
			nome: 'Patrícia da Captura',
			href: null,
			cpf: '—',
			corretor: '—',
			espera: '2 h',
			estado: 'NOVO',
			vencendoOPrazo: false,
			origem: 'Instagram',
			whatsapp: '83999990000',
		},
		{
			id: '5',
			nome: 'Sandra Lima',
			href: '/dwhub/clientes/5',
			cpf: '•••.145.•••-••',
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
			corretor: 'Diego Barros',
			espera: '4 h',
			estado: 'RECUPERADO',
			vencendoOPrazo: false,
		},
	],
}

/** Triar, delegar e retomar (task 62): nas histórias, sem efeito. */
const semEfeito = () => {}

export const Padrao: StoryObj<typeof LeadsParaRecuperar> = {
	args: { ...padrao, triagem: { aoTriar: semEfeito, aoDelegar: semEfeito, aoRetomar: semEfeito } },
}

/** O seletor num corretor: lista, abas e indicadores ficam no recorte dele. */
export const FiltradoPorCorretor: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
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

/**
 * Task 72: os filtros da triagem e da atribuição junto do de corretor, aqui em "Não triado". Fora do pen
 * (e da task 36): as outras histórias, sem `filtros`, ficam com o cabeçalho da task 53.
 */
export const FiltradoPorTriagem: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
		filtros: {
			triagem: {
				rotulo: 'Não triado',
				opcoes: comTodos('Todas as triagens', TRIAGENS_DA_FILA),
			},
			atribuicao: {
				rotulo: 'Toda atribuição',
				opcoes: comTodos('Toda atribuição', ATRIBUICOES_DA_FILA),
			},
			aoFiltrarTriagem: semEfeito,
			aoFiltrarAtribuicao: semEfeito,
		},
		leads: padrao.leads.filter(l => !l.triagem),
	},
}

/**
 * Task 76: os filtros de origem e de crédito junto dos de antes, o estado completo do envio no seletor de
 * atribuição e o envio vivo como selo na coluna do corretor. Fora do pen, sem régua de fidelidade.
 */
export const FiltradoPorEnvioOrigemECredito: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
		filtros: {
			triagem: { rotulo: 'Todas as triagens', opcoes: comTodos('Todas as triagens', TRIAGENS_DA_FILA) },
			atribuicao: { rotulo: 'Envio expirado', opcoes: comTodos('Toda atribuição', ATRIBUICOES_DA_FILA) },
			origem: { rotulo: 'Instagram', opcoes: comTodos('Toda origem', ORIGENS_DA_FILA) },
			credito: { rotulo: 'Todo crédito', opcoes: comTodos('Todo crédito', CREDITOS_DA_FILA) },
			aoFiltrarTriagem: semEfeito,
			aoFiltrarAtribuicao: semEfeito,
			aoFiltrarOrigem: semEfeito,
			aoFiltrarCredito: semEfeito,
		},
		leads: padrao.leads.slice(0, 3).map((l, i) =>
			i === 0
				? {
						...l,
						corretor: '—',
						envioSelo: {
							rotulo: 'Aguardando Rafael Lima',
							apoio: 'Não alterar notificação • 4 min',
							tom: 'warn' as const,
						},
					}
				: l,
		),
	},
}

/**
 * Task 95 (reunião de 08/10) e o botão de 17/11: a fila pelos mais recentes, com o botão "Mais recentes / Mais
 * antigos" no fim dos filtros, e a seleção em lote ligada, como na tela conectada. Fora do pen e da régua, como os
 * filtros da task 72.
 */
export const OrdenadoPorRecentes: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
		subtituloDaFila: 'Mais recentes primeiro',
		filtros: {
			triagem: { rotulo: 'Todas as triagens', opcoes: comTodos('Todas as triagens', TRIAGENS_DA_FILA) },
			atribuicao: { rotulo: 'Toda atribuição', opcoes: comTodos('Toda atribuição', ATRIBUICOES_DA_FILA) },
			origem: { rotulo: 'Toda origem', opcoes: comTodos('Toda origem', ORIGENS_DA_FILA) },
			credito: { rotulo: 'Todo crédito', opcoes: comTodos('Todo crédito', CREDITOS_DA_FILA) },
			aoFiltrarTriagem: semEfeito,
			aoFiltrarAtribuicao: semEfeito,
			aoFiltrarOrigem: semEfeito,
			aoFiltrarCredito: semEfeito,
		},
		ordem: { ordem: 'RECENTES', aoTrocar: semEfeito },
		aoDelegarEmLote: semEfeito,
		aoEnviarEmLote: semEfeito,
	},
}

/** Um clique no botão: a fila pelos mais antigos. */
export const OrdenadoPorAntigos: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...OrdenadoPorRecentes.args,
		subtituloDaFila: 'Mais antigos primeiro',
		ordem: { ordem: 'ANTIGOS', aoTrocar: semEfeito },
	},
}

/**
 * A seleção em lote ligada (alterações de 01/10): o "Selecionar" abre a coluna das caixas. Fora da régua;
 * existe para a e2e de celular medir o cartão com a caixa no canto (task 91).
 */
export const ComSelecaoEmLote: StoryObj<typeof LeadsParaRecuperar> = {
	args: { ...Padrao.args, aoDelegarEmLote: () => {}, aoEnviarEmLote: () => {} },
}

/** A gerente logada que a leitura traz (task 118: `voce`), e os corretores ativos do "Enviar lead". */
const VOCE = { id: 'g1', nome: 'Gabriela Pires', email: 'gabriela@dwhub.com.br' }
const PARA_ENVIAR = [
	{ id: 'c1', nome: 'Camila Rocha', email: 'camila@dwhub.com.br' },
	{ id: 'c2', nome: 'Diego Barros', email: 'diego@dwhub.com.br' },
]

/**
 * O "Enviar lead" com a própria gerente escolhida (task 118): "Você (Nome)" em primeiro, e o rodapé diz que o
 * lead é dela na hora, sem os 5 minutos. Fora do pen (o diálogo não existe lá), sem régua de fidelidade.
 */
export const EnvioASiMesma: StoryObj<typeof LeadsParaRecuperar> = {
	name: 'Envio a si mesma',
	args: {
		...Padrao.args,
		envio: {
			titulo: 'Enviar lead',
			subtitulo: 'Patrícia da Captura · sem corretor',
			busca: '',
			opcoes: corretoresDoEnvio(PARA_ENVIAR, VOCE, '', null),
			escolhido: VOCE.id,
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		},
	},
}

/**
 * Envios esperando o aceite da gerente logada (task 118): o cartão do topo leva ao modo corretor. Fora do pen;
 * existe para a e2e de celular medir o cartão a 390 px.
 */
export const EnviosParaVoce: StoryObj<typeof LeadsParaRecuperar> = {
	name: 'Envios para você',
	args: {
		...Padrao.args,
		enviosParaVoce: {
			titulo: '2 leads foram enviados a você',
			detalhe: 'O primeiro vence às 14:32. Aceite no modo corretor.',
			aoAtender: () => {},
		},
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
