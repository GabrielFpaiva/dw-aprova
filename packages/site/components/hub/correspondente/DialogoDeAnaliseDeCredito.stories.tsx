import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { DialogoDeAnaliseDeCredito } from '../DialogoDeAnaliseDeCredito'
import { Processo } from './Processo'
import { Padrao as ProcessoPadrao } from './Processo.stories'

/** A C02 com os documentos recebidos: a análise de crédito é o que o processo espera (task 65). */
const processoNaAnalise = {
	...(ProcessoPadrao.args as Parameters<typeof Processo>[0]),
	processo: {
		titulo: 'Ana Paula Santos',
		iniciais: 'AS',
		situacao: { rotulo: 'Documentos há 2 dias', tom: 'neutro' as const },
		dados: 'Reserva do Vale · T2 · 704  ·  quem cuida do cliente é Marina Souza',
	},
	acoes: ['REGISTRAR_ANALISE_DE_CREDITO' as const],
	contagem: { documentos: 7, simulacoes: 0, retornos: 0 },
	etapas: [
		{
			titulo: 'Documentos recebidos',
			detalhe: '28/09 · 7 arquivos anexados por Marina Souza',
			estado: 'atual' as const,
		},
		{ titulo: 'Análise de crédito', detalhe: '—', estado: 'futuro' as const },
		{ titulo: 'Simulação', detalhe: '—', estado: 'futuro' as const },
		{ titulo: 'Aguardando assinatura', detalhe: '—', estado: 'futuro' as const },
		{ titulo: 'Documentação enviada', detalhe: '—', estado: 'futuro' as const },
		{ titulo: 'Em análise', detalhe: '—', estado: 'futuro' as const },
		{ titulo: 'Conformidade', detalhe: '—', estado: 'futuro' as const },
	],
	retornos: [],
	aoRegistrarCredito: () => undefined,
}

/**
 * Task 65 · "Registrar análise de crédito" sobre a C02 nos documentos recebidos. Sem nó no pen, então
 * sem `parameters.fidelity`. O financiamento da D05 (Gerente) usa o mesmo diálogo.
 */
const meta: Meta<typeof DialogoDeAnaliseDeCredito> = {
	title: 'Hub/Correspondente/C02 Análise de crédito',
	component: DialogoDeAnaliseDeCredito,
	parameters: { layout: 'fullscreen' },
	render: args => (
		<>
			<Processo {...processoNaAnalise} />
			<DialogoDeAnaliseDeCredito {...args} />
		</>
	),
	args: { subtitulo: 'Ana Paula Santos · Reserva do Vale · T2 · 704', resultado: '', condicao: '' },
}
export default meta

type Story = StoryObj<typeof DialogoDeAnaliseDeCredito>

/** Aberto, sem resultado: o primário espera a escolha. */
export const Padrao: Story = {}

export const Aprovado: Story = { args: { resultado: 'APROVADO_30' } }

/** Condicionado pede a condição; ela fica no processo, e não na auditoria. */
export const Condicionado: Story = {
	args: { resultado: 'CONDICIONADO', condicao: 'Entrada mínima de R$ 20 mil, com o FGTS' },
}

export const Registrando: Story = { args: { resultado: 'RECUSADO', salvando: true } }

/** Task 96: com a API que aceita, a descrição e o print, opcionais, em qualquer resultado. */
export const ComPrintEDescricao: Story = {
	args: {
		resultado: 'APROVADO_30',
		comAnexos: true,
		descricao: 'Consulta feita no sistema do banco em 08/10. Renda confirmada.',
		print: new File([new Uint8Array(1)], 'tela-do-banco.png', { type: 'image/png' }),
	},
}

/** A C02 depois da análise com descrição e print: o painel da lateral mostra os dois. */
export const AnaliseComPrintNaTela: StoryObj<typeof Processo> = {
	render: () => (
		<Processo
			{...processoNaAnalise}
			acoes={[]}
			analiseDeCredito={{
				resumo: 'Aprovado · 30% do imóvel · 08/10 · Rodrigo Caldas',
				descricao: 'Consulta feita no sistema do banco em 08/10. Renda confirmada.',
				aoBaixarPrint: () => undefined,
			}}
		/>
	),
}

/** A C02 com a ação, sem o diálogo: o "O que fazer agora" oferece só a análise. */
export const NaTela: StoryObj<typeof Processo> = {
	render: () => <Processo {...processoNaAnalise} />,
}
