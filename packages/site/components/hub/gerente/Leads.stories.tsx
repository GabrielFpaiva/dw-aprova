import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { corretoresDoEnvio } from '@/lib/hub/envioDoLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import {
	ATRIBUICOES_DA_FILA,
	CREDITOS_DA_FILA,
	ORIGENS_DA_FILA,
	TRIAGENS_DA_FILA,
} from '@/lib/hub/leadsDoGerente'
import { EstadoDaTela } from '../EstadoDaTela'
import {
	CabecalhoDaFila,
	type FiltrosDaFila,
	LeadsParaRecuperar,
	type LeadsParaRecuperarProps,
} from './Leads'
import { NAVBAR_DO_GERENTE } from './navbar'

/**
 * A02 do Gerente (task 53). A `Padrao` segue o nó `usvJ9` do `dw-hub.pen` (125-A, D-4): o nó antigo (lQNyh) saiu do
 * pen com o admin, e o novo desenha a barra de filtros. As outras histórias ficam fora da régua.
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

/** Triagem, atribuição, origem e crédito, com o escolhido que a história disser (D-16: o corretor não é uma delas). */
function filtrosDaFila(
	escolhidos: Partial<Record<'triagem' | 'atribuicao' | 'origem' | 'credito', string>> = {},
) {
	return {
		triagem: { escolhido: escolhidos.triagem ?? null, opcoes: TRIAGENS_DA_FILA },
		atribuicao: { escolhido: escolhidos.atribuicao ?? null, opcoes: ATRIBUICOES_DA_FILA },
		origem: { escolhido: escolhidos.origem ?? null, opcoes: ORIGENS_DA_FILA },
		credito: { escolhido: escolhidos.credito ?? null, opcoes: CREDITOS_DA_FILA },
	} satisfies FiltrosDaFila
}

const padrao: LeadsParaRecuperarProps = {
	iniciais: 'GP',
	// a linha de indicadores do pen (LrjjM): "34 na fila · 8 novos esta semana · 4 vencendo o prazo · 19 recuperados no mês (56%)"
	indicadores: {
		naFila: 34,
		novosNaSemana: 8,
		vencendoOPrazo: 4,
		recuperadosNoMes: 19,
		recuperadosSobreContatados: 56,
	},
	// a aba "Vencendo o prazo" na posição 1, com a contagem dos indicadores (a API com a chave `prazo` no `recorte`)
	comAbaVencendo: true,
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
	// o desenho do pen (usvJ9): "Filtrar" sem filtro ligado, "34 leads" e o botão "Mais recentes"
	filtros: filtrosDaFila(),
	total: 34,
	ordem: { ordem: 'RECENTES', aoTrocar: () => {} },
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
	parameters: { fidelity: { pen: 'usvJ9', kind: 'screens' } },
}

/**
 * Uma carteira de um corretor, como a leitura a devolve: lista, abas e indicadores no recorte dele. O corretor não é
 * filtro da barra (D-16): o `corretorEscolhido` não vira chip.
 */
export const FiltradoPorCorretor: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
		corretorEscolhido: 'Camila Rocha',
		total: 2,
		indicadores: {
			naFila: 2,
			novosNaSemana: 1,
			vencendoOPrazo: 1,
			recuperadosNoMes: 0,
			recuperadosSobreContatados: 0,
		},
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
 * A aba "Vencendo o prazo" ligada (125-D, D-3): só os leads que vencem o prazo. O total da barra é o `pagina.total` da
 * leitura (as duas linhas), e o "de M" é a contagem da aba, a dos indicadores (4): "2 de 4 leads". Fora da régua.
 */
export const VencendoOPrazo: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
		abaAtiva: 'VENCENDO',
		total: 2,
		leads: padrao.leads.filter(l => l.vencendoOPrazo),
	},
}

/**
 * Task 72: a triagem e a atribuição (a API da 72, sem origem nem crédito), aqui com "Não triado" ligado: o chip, o
 * "Filtrar (1)", o "Limpar tudo" e o "6 de 34 leads". Fora da régua.
 */
export const FiltradoPorTriagem: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
		filtros: {
			triagem: { escolhido: 'NAO_TRIADO', opcoes: TRIAGENS_DA_FILA },
			atribuicao: { escolhido: null, opcoes: ATRIBUICOES_DA_FILA },
		},
		leads: padrao.leads.filter(l => !l.triagem),
		total: padrao.leads.filter(l => !l.triagem).length,
	},
}

/**
 * Task 76: origem e crédito junto dos de antes, o estado completo do envio na atribuição e o envio vivo como selo na
 * coluna do corretor. Dois filtros ligados (atribuição e origem) e a busca: dois chips, "Filtrar (2)". Fora do pen,
 * sem régua de fidelidade.
 */
export const FiltradoPorEnvioOrigemECredito: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
		filtros: filtrosDaFila({ atribuicao: 'EXPIRADO', origem: 'INSTAGRAM' }),
		busca: 'ana',
		total: 3,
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
 * antigos" no fim da barra, e a seleção em lote ligada (o "Selecionar" é o `extra` da barra), como na tela conectada.
 * Fora do pen e da régua.
 */
export const OrdenadoPorRecentes: StoryObj<typeof LeadsParaRecuperar> = {
	args: {
		...Padrao.args,
		subtituloDaFila: 'Mais recentes primeiro',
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
		total: 0,
		indicadores: {
			naFila: 0,
			novosNaSemana: 0,
			vencendoOPrazo: 0,
			recuperadosNoMes: 0,
			recuperadosSobreContatados: 0,
		},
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
			cabecalho={<CabecalhoDaFila />}
			navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais: 'GP' }}
		/>
	),
}

/** A leitura falhou: o erro com o "Tentar de novo". */
export const Erro = {
	render: () => (
		<EstadoDaTela
			forma={ESQUELETO_DA_TELA.A02}
			cabecalho={<CabecalhoDaFila />}
			navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais: 'GP' }}
			erro={new Error('Falha de rede')}
		/>
	),
}
