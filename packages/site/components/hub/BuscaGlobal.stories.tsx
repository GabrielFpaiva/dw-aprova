import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import type { BuscaGlobalLida, EstadoDaBusca } from '@/lib/hub/buscaGlobal'
import type { BuscarNaNavbar } from './BuscaGlobal'
import { AREAS_DO_CORRETOR, AREAS_DO_GERENTE, Navbar, type NavbarProps } from './Navbar'
import './catalogo.css'

/**
 * Os nomes e unidades da G01 do pen (`ysrnR`), como dado fixo. O pen desenha a G01 como página de
 * resultados; aqui ela abre sob o campo da navbar, então não há `fidelity`: a régua mediria outra
 * composição. A navbar é a do b001Qn sem o sino: fora do layout não há papel para ler a contagem (task 23).
 */
const RESULTADO: BuscaGlobalLida = {
	clientes: {
		itens: [
			{
				id: 'c1',
				nome: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				corretor: 'Marina Souza',
			},
			{ id: 'c2', nome: 'Ana Paula Ribeiro', cpf: '•••.037.•••-••', unidade: null, corretor: 'Diego Barros' },
		],
		temMais: false,
	},
	negociacoes: {
		itens: [
			{
				id: 'n1',
				clienteId: 'c1',
				cliente: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				corretor: 'Marina Souza',
			},
		],
		temMais: false,
	},
	processos: {
		itens: [
			{
				id: 'p1',
				negociacaoId: 'n1',
				cliente: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				etapa: 'EM_ANALISE',
			},
		],
		temMais: false,
	},
}

const vazio = { itens: [], temMais: false }
const SEM_NADA: BuscaGlobalLida = { clientes: vazio, negociacoes: vazio, processos: vazio }

/** A API da story: acha "ana" (e o CPF 482), e nada mais. */
const buscarFixo: BuscarNaNavbar = async termo => (/ana|482/i.test(termo) ? RESULTADO : SEM_NADA)

const pronto = (resultado: BuscaGlobalLida): { termo: string; estado: EstadoDaBusca<BuscaGlobalLida> } => ({
	termo: 'ana paula',
	estado: { estado: 'pronto', termo: 'ana paula', resultado },
})

function Quadro(props: NavbarProps) {
	return (
		<div className="dwhub-tela" style={{ minHeight: 720 }}>
			<Navbar {...props} />
		</div>
	)
}

const meta: Meta<typeof Quadro> = {
	title: 'Hub/Perfil/G01 Busca global',
	component: Quadro,
	parameters: { layout: 'fullscreen' },
}
export default meta

type Story = StoryObj<typeof Quadro>

/** O Gerente acha tudo: clientes, negociações e processos. */
export const DoGerente: Story = {
	args: {
		iniciais: 'GF',
		areas: AREAS_DO_GERENTE,
		buscaGlobal: { papel: 'GERENTE', buscar: buscarFixo, inicial: pronto(RESULTADO) },
	},
}

/** O corretor, na carteira dele: clientes e negociações. */
export const DoCorretor: Story = {
	args: {
		iniciais: 'MS',
		areas: AREAS_DO_CORRETOR,
		buscaGlobal: {
			papel: 'CORRETOR',
			buscar: buscarFixo,
			inicial: pronto({ ...RESULTADO, negociacoes: { ...RESULTADO.negociacoes, temMais: true } }),
		},
	},
}

export const SemResultado: Story = {
	args: {
		iniciais: 'MS',
		areas: AREAS_DO_CORRETOR,
		buscaGlobal: {
			papel: 'CORRETOR',
			buscar: buscarFixo,
			inicial: { termo: 'zeca', estado: { estado: 'pronto', termo: 'zeca', resultado: SEM_NADA } },
		},
	},
}

export const Erro: Story = {
	args: {
		iniciais: 'MS',
		areas: AREAS_DO_CORRETOR,
		buscaGlobal: {
			papel: 'CORRETOR',
			buscar: buscarFixo,
			inicial: { termo: 'ana', estado: { estado: 'erro', termo: 'ana' } },
		},
	},
}

/** A navbar como fica em toda tela: o campo fechado. Digitar "ana" abre a lista. */
export const Fechada: Story = {
	args: {
		iniciais: 'MS',
		areas: AREAS_DO_CORRETOR,
		buscaGlobal: { papel: 'CORRETOR', buscar: buscarFixo },
	},
}
