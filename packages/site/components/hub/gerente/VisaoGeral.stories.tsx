import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { DialogoDeNovoLead } from '../corretor/DialogoDeNovoLead'
import { EstadoDaTela } from '../EstadoDaTela'
import { DESEMPENHO, FINANCEIRO, ITENS_DO_GERENTE, MEU_PERFIL } from '../menuDoPerfil'
import { AutorizarAcesso, RecusarAcesso } from './DecisaoDeAcesso'
import { NAVBAR_DO_GERENTE } from './navbar'
import { VisaoGeralGerente } from './VisaoGeral'

const meta: Meta<typeof VisaoGeralGerente> = {
	title: 'Hub/Gerente/D01 Visão geral',
	component: VisaoGeralGerente,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof VisaoGeralGerente> = {
	parameters: { fidelity: { pen: 'GdHgq', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		subtitulo: '6 pedidos esperam por você',
		equipe: {
			corretores: { valor: 8, detalhe: 'com carteira de clientes' },
			correspondentes: { valor: 3, detalhe: 'atendendo processos de financiamento' },
			convites: { valor: 2, detalhe: 'esperando o primeiro acesso' },
		},
		liberacoes: [
			{
				id: 'l1',
				titulo: 'Carlos Henrique Lima',
				detalhe: 'Pedido por Marina Souza · reenviar a matrícula ao cartório',
				quando: 'há 3 h',
			},
			{
				id: 'l2',
				titulo: 'Priscila Andrade',
				detalhe: 'Pedido por Diego Barros · segunda via do contrato para o cliente',
				quando: 'há 1 d',
			},
		],
		desistencias: [
			{
				id: 'd1',
				href: '/dwhub/negociacoes/n3',
				titulo: 'Thiago Souza',
				detalhe: 'Corretor Diego Barros · perdeu o emprego e não consegue arcar com a parcela',
				quando: 'há 5 h',
			},
			{
				id: 'd2',
				href: '/dwhub/negociacoes/n4',
				titulo: 'Letícia Prado',
				detalhe: 'Corretor Camila Rocha · vai comprar com a família em outra cidade',
				quando: 'há 2 d',
			},
		],
		pedidosDoTitular: [
			{
				id: 'p1',
				href: '/dwhub/pedidos-do-titular/p1',
				titulo: 'Juliana Prado',
				detalhe: 'Eliminação · E-mail',
				quando: 'vencido',
				urgente: true,
			},
			{
				id: 'p2',
				href: '/dwhub/pedidos-do-titular/p2',
				titulo: 'Ana Paula Santos',
				detalhe: 'Cópia dos dados · WhatsApp',
				quando: '2 d',
				urgente: true,
			},
		],
	},
}

/** D01.1: nada esperando e equipe zerada — o estado vazio de cada bloco. */
export const NadaEsperando: StoryObj<typeof VisaoGeralGerente> = {
	parameters: { fidelity: { pen: 'zJlsH', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		subtitulo: 'Nada espera por você',
		equipe: {
			corretores: { valor: 0, detalhe: 'convide um corretor em Equipe' },
			correspondentes: { valor: 0, detalhe: 'convide um correspondente em Equipe' },
			convites: { valor: 0, detalhe: 'nenhum esperando' },
		},
		liberacoes: [],
		desistencias: [],
		pedidosDoTitular: [],
	},
}

/**
 * D02: o menu do perfil do Gerente aberto — auditoria, configurações e pedidos do titular. Medido
 * contra o pen, que ainda não tem o "Financeiro" (task 69), as "Metas e desempenho" (task 73) nem o "Meu perfil" (task 92): saem
 * daqui, e a story de baixo mostra o menu de hoje. Quando o pen desenhar os itens (task 36), esta volta a usar `ITENS_DO_GERENTE` inteiro.
 */
export const MenuDoPerfil: StoryObj<typeof VisaoGeralGerente> = {
	parameters: { fidelity: { pen: 'Vnnm7', kind: 'screens' } },
	args: {
		...Padrao.args,
		menuDoPerfil: {
			itens: ITENS_DO_GERENTE.filter(
				item => item !== FINANCEIRO && item !== DESEMPENHO && item !== MEU_PERFIL,
			),
			aberto: true,
		},
	},
}

/** O menu de hoje, com o "Financeiro" (task 69), as "Metas e desempenho" (task 73) e o "Meu perfil" (task 92), que o pen não desenha. */
export const MenuDoPerfilComFinanceiro: StoryObj<typeof VisaoGeralGerente> = {
	args: { ...Padrao.args, menuDoPerfil: { itens: ITENS_DO_GERENTE, aberto: true } },
}

/** A recusa da API ao liberar ou recusar um acesso, no aviso flutuante. O pen não desenha o aviso. */
export const RecusaDaApi: StoryObj<typeof VisaoGeralGerente> = {
	args: { ...Padrao.args, erro: 'Este pedido já foi decidido.' },
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A01} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}

/** Anexo B, P2 do N6: autorizar o acesso pergunta antes. Sem nó no pen. */
export const AutorizarAcessoAberto: StoryObj<typeof VisaoGeralGerente> = {
	name: 'D01 · Autorizar acesso',
	args: {
		...Padrao.args,
		sobreposicao: <AutorizarAcesso cliente="Carlos Henrique Lima" solicitante="Marina Souza" />,
	},
}

/** Anexo B, P2 do N6: a recusa pede o motivo no diálogo, e não num `window.prompt`. Sem nó no pen. */
export const RecusarAcessoSemMotivo: StoryObj<typeof VisaoGeralGerente> = {
	name: 'D01 · Recusar acesso (sem motivo)',
	args: {
		...Padrao.args,
		sobreposicao: <RecusarAcesso cliente="Carlos Henrique Lima" solicitante="Marina Souza" motivo="" />,
	},
}

export const RecusarAcessoRecusado: StoryObj<typeof VisaoGeralGerente> = {
	name: 'D01 · Recusar acesso (recusado pela API)',
	args: {
		...Padrao.args,
		sobreposicao: (
			<RecusarAcesso
				cliente="Carlos Henrique Lima"
				solicitante="Marina Souza"
				motivo="O contrato já foi registrado"
				erro="Este pedido já foi decidido."
			/>
		),
	},
}

/**
 * O "Novo lead" do Gerente (decisão de 30/09, task 18): o verde na navbar e o diálogo aberto. Sem nó no
 * pen, como o da B01: fora da régua.
 */
export const NovoLead: StoryObj<typeof VisaoGeralGerente> = {
	args: { ...Padrao.args, aoNovoLead: () => {} },
	render: args => (
		<>
			<VisaoGeralGerente {...args} />
			<DialogoDeNovoLead
				doGerente
				valores={{
					nome: 'Marcos Vieira',
					cpf: '529.982.247-25',
					telefone: '(83) 9 9876-5432',
					email: '',
					origem: '',
					observacao: '',
					primeiroImovel: 'SIM',
				}}
				erros={{}}
			/>
		</>
	),
}
