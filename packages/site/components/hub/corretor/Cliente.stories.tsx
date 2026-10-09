import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Handshake } from 'lucide-react'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { ETAPA_CLIENTE, rotuloNoCabecalho } from '../etapas'
import { Cliente } from '../gerente/Cliente'
import { Padrao as A04 } from '../gerente/Cliente.stories'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

/** A A04 vista pelo corretor: navbar dele, sem trocar corretor nem correspondente (é do Gerente). */
const meta: Meta<typeof Cliente> = {
	title: 'Hub/Corretor/B16 Cliente',
	component: Cliente,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const B16Cliente: StoryObj<typeof Cliente> = {
	name: 'B16 · Cliente (detalhe)',
	parameters: { fidelity: { pen: 'RAxNU', kind: 'screens' } },
	args: { ...A04.args, iniciaisUsuario: 'MS', doCorretor: true },
}

/** Task 17: sem negociação nem unidade em vista, o painel da unidade só oferece registrar interesse. Sem nó no pen. */
export const B16SemUnidade: StoryObj<typeof Cliente> = {
	name: 'B16 · Cliente sem unidade (registrar interesse)',
	args: {
		...B16Cliente.args,
		cliente: {
			...(A04.args?.cliente as NonNullable<NonNullable<typeof A04.args>['cliente']>),
			etapa: rotuloNoCabecalho('SEM_NEGOCIACAO', ETAPA_CLIENTE.SEM_NEGOCIACAO),
		},
		contagem: { DOCUMENTOS: 0, HISTORICO: 2 },
		jornada: A04.args?.jornada?.map(p => ({ ...p, detalhe: '—', estado: 'futuro' as const })),
		unidade: null,
		proximoPasso: {
			titulo: 'Abrir a negociação',
			detalhe: 'Escolha o imóvel e o andar com o cliente para começar.',
			botao: { rotulo: 'Iniciar negociação', icone: Handshake, aoClicar: () => {} },
		},
		aoRegistrarInteresse: () => {},
	},
}

/** Task 17: com o interesse registrado, a unidade dele aparece, e dá para registrar outro. Sem nó no pen. */
export const B16ComInteresse: StoryObj<typeof Cliente> = {
	name: 'B16 · Cliente com interesse registrado',
	args: {
		...B16SemUnidade.args,
		cliente: {
			...(A04.args?.cliente as NonNullable<NonNullable<typeof A04.args>['cliente']>),
			etapa: rotuloNoCabecalho('INTERESSE_RECEBIDO', ETAPA_CLIENTE.INTERESSE_RECEBIDO),
		},
		contagem: { INTERESSES: 1, DOCUMENTOS: 0, HISTORICO: 3 },
		jornada: A04.args?.jornada?.map((p, i) =>
			i === 0
				? { ...p, detalhe: '28/09 · Reserva do Vale · T2 · 704', estado: 'atual' as const }
				: { ...p, detalhe: '—', estado: 'futuro' as const },
		),
		unidade: {
			titulo: 'Unidade de interesse',
			href: '/dwhub/imoveis',
			dados: [
				{ rotulo: 'Empreendimento', valor: 'Reserva do Vale' },
				{ rotulo: 'Unidade', valor: 'T2 · 704 · 7º andar' },
				{ rotulo: 'Metragem', valor: '78 m² · 3 quartos' },
				{ rotulo: 'Valor', valor: 'R$ 342.000' },
				{ rotulo: 'Situação', valor: 'Disponível' },
			],
		},
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B16} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof Cliente> = {
	args: B16Cliente.args,
	parameters: { movimento: true },
}
