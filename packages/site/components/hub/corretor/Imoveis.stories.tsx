import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { ImoveisDoCorretor, ImoveisSemEmpreendimento } from './Imoveis'

const meta: Meta<typeof ImoveisDoCorretor> = {
	title: 'Hub/Corretor/B10 Imóveis',
	component: ImoveisDoCorretor,
	parameters: { layout: 'fullscreen' },
}
export default meta

/**
 * Task 93 (reunião de 08/10): a B10 lista os empreendimentos, não as unidades. O desenho wcGVg foi atualizado
 * na task 36 para voltar à régua.
 */
const EMPREENDIMENTOS = [
	{ id: '1', nome: 'Reserva do Vale', valor: 'R$ 281.000', capa: null },
	{ id: '2', nome: 'Alto da Serra', valor: 'R$ 334.000', capa: null },
	{ id: '3', nome: 'Jardim Atlântico', valor: 'Valor a informar', capa: null },
]

export const Padrao: StoryObj<typeof ImoveisDoCorretor> = {
	parameters: { fidelity: { pen: 'wcGVg', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		aoIniciarNegociacao: () => {},
		subtitulo: '3 empreendimentos à venda · consulta apenas, o estoque é do Gerente',
		busca: '',
		acao: null,
		empreendimentos: EMPREENDIMENTOS,
	},
}

/** Com um cliente escolhido (`?cliente=`): cada cartão pede a preferência de andar antes da ação. */
export const EscolhendoParaOCliente: StoryObj<typeof ImoveisDoCorretor> = {
	args: {
		...Padrao.args,
		subtitulo: 'Escolha o empreendimento e a preferência de andar para registrar o interesse do cliente',
		acao: 'Registrar interesse',
		preferencias: { '1': 'TERREO' },
	},
}

/** Estoque sem empreendimento: a tela diz isso em vez de ficar no esqueleto. */
export const SemEmpreendimento: StoryObj<typeof ImoveisDoCorretor> = {
	render: () => <ImoveisSemEmpreendimento iniciais="MS" />,
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.B10} navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS' }} />
	),
}
