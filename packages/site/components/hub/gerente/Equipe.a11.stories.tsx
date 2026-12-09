import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { Equipe } from './Equipe'
import { NAVBAR_DO_GERENTE } from './navbar'

const meta: Meta<typeof Equipe> = {
	title: 'Hub/Admin/A11 Equipe',
	component: Equipe,
	parameters: { layout: 'fullscreen' },
}
export default meta

const redistribuir = [
	{ id: 'redistribuir', rotulo: 'Redistribuir' },
	{ id: 'desativar', rotulo: 'Desativar', perigosa: true },
]

export const Padrao: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'JK41B', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		corretores: { valor: 8, detalhe: '2 sem lead novo há 7 dias' },
		correspondentes: { valor: 3, detalhe: 'carga média de 17 processos' },
		convites: { valor: 2, detalhe: 'enviados há 3 dias' },
		contagem: {
			TODOS: 14,
			CORRETORES: 8,
			CORRESPONDENTES: 3,
			ADMINISTRADORES: 2,
			FINANCEIRO: 0,
			DESATIVADOS: 1,
		},
		abaAtiva: 'TODOS',
		// o desenho do pen (JK41B): busca e "14 pessoas", sem o "Filtrar por perfil" (125-A, C-5)
		total: 14,
		pessoas: [
			{
				id: '1',
				nome: 'Marina Souza',
				iniciais: 'MS',
				email: 'marina.souza@dwaprova.com.br',
				perfil: 'Corretora',
				carga: '32 clientes',
				ultimaAtividade: 'hoje, 08:12',
				situacao: { rotulo: 'Ativa', tom: 'green' },
				acoes: redistribuir,
			},
			{
				id: '2',
				nome: 'Diego Barros',
				iniciais: 'DB',
				email: 'diego.barros@dwaprova.com.br',
				perfil: 'Corretor',
				carga: '27 clientes',
				ultimaAtividade: 'hoje, 07:40',
				situacao: { rotulo: 'Ativo', tom: 'green' },
				acoes: redistribuir,
			},
			{
				id: '3',
				nome: 'Rodrigo Caldas',
				iniciais: 'RC',
				email: 'rodrigo.caldas@dwaprova.com.br',
				perfil: 'Correspondente',
				carga: '23 processos',
				ultimaAtividade: 'hoje, 09:02',
				situacao: { rotulo: 'Sobrecarregado', tom: 'warn' },
				acoes: redistribuir,
			},
			{
				id: '4',
				nome: 'Fernanda Melo',
				iniciais: 'FM',
				email: 'fernanda.melo@dwaprova.com.br',
				perfil: 'Correspondente',
				carga: '19 processos',
				ultimaAtividade: 'ontem, 18:20',
				situacao: { rotulo: 'Ativa', tom: 'green' },
				acoes: redistribuir,
			},
			{
				id: '5',
				nome: 'Sérgio Prado',
				iniciais: 'SP',
				email: 'sergio.prado@dwaprova.com.br',
				perfil: 'Gerente',
				carga: null,
				ultimaAtividade: 'ontem, 16:55',
				situacao: { rotulo: 'Ativo', tom: 'green' },
				acoes: [
					{ id: 'permissoes', rotulo: 'Permissões' },
					{ id: 'desativar', rotulo: 'Desativar', perigosa: true },
				],
			},
			{
				id: '6',
				nome: 'Paulo Nunes',
				iniciais: 'PN',
				email: 'paulo.nunes@dwaprova.com.br',
				perfil: 'Corretor',
				carga: '0 clientes',
				ultimaAtividade: null,
				situacao: { rotulo: 'Convite pendente', tom: 'info' },
				acoes: [{ id: 'reenviar', rotulo: 'Reenviar convite' }],
			},
		],
	},
}

/** 125-A: a busca local ligada, com o "Limpar tudo" e o "1 de 14 pessoas". Fora do pen e da régua. */
export const ComBusca: StoryObj<typeof Equipe> = {
	args: {
		...Padrao.args,
		busca: 'marina',
		total: 1,
		pessoas: (Padrao.args?.pessoas ?? []).slice(0, 1),
	},
}

/** A resposta atual da API: contato em todos os perfis, nulo no convite (task 92). */
export const ComContato: StoryObj<typeof Equipe> = {
	args: {
		...Padrao.args,
		pessoas: Padrao.args?.pessoas?.map(p => ({
			...p,
			whatsapp: p.id === '6' ? null : '83977776666',
		})),
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A11} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
