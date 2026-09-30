import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { DialogoDeAnotacao } from '../DialogoDeAnotacao'
import { Processo } from './Processo'
import { Padrao as ProcessoPadrao } from './Processo.stories'

/**
 * Task 67 · "Adicionar etapa": a anotação na linha do tempo, sobre a C02 com duas anotações já
 * intercaladas nas etapas. Sem nó no pen, então sem `parameters.fidelity`. A B08 usa o mesmo diálogo.
 */
const meta: Meta<typeof DialogoDeAnotacao> = {
	title: 'Hub/Correspondente/C02 Adicionar etapa',
	component: DialogoDeAnotacao,
	parameters: { layout: 'fullscreen' },
	render: args => (
		<>
			<Processo
				{...(ProcessoPadrao.args as Parameters<typeof Processo>[0])}
				aoAdicionarEtapa={() => undefined}
				etapas={[
					{
						titulo: 'Documentos recebidos',
						detalhe: '19/09 · 7 arquivos anexados por Marina Souza',
						estado: 'feito',
					},
					{
						titulo: 'Cliente vai juntar o 13º para a entrada',
						detalhe: '20/09 · Marina Souza · corretor',
						estado: 'feito',
						anotacao: true,
						chave: 'a1',
					},
					{ titulo: 'Simulação', detalhe: '22/09 · parcela estimada de R$ 1.847', estado: 'feito' },
					{ titulo: 'Aguardando assinatura', detalhe: '27/09', estado: 'atual' },
					{
						titulo: 'Banco pediu a certidão de nascimento atualizada',
						detalhe: '28/09 · Rodrigo Caldas · correspondente',
						estado: 'feito',
						anotacao: true,
						chave: 'a2',
					},
					{ titulo: 'Documentação enviada', detalhe: '—', estado: 'futuro' },
					{ titulo: 'Em análise', detalhe: '—', estado: 'futuro' },
					{ titulo: 'Conformidade', detalhe: '—', estado: 'futuro' },
				]}
			/>
			<DialogoDeAnotacao {...args} />
		</>
	),
	args: { subtitulo: 'Ana Paula Santos · Reserva do Vale · T2 · 704', texto: '' },
}
export default meta

type Story = StoryObj<typeof DialogoDeAnotacao>

/** Aberto e vazio: o primário espera o texto. */
export const Padrao: Story = {}

export const Preenchido: Story = {
	args: { texto: 'Cliente viaja até o dia 10; retomar a assinatura depois' },
}

/** Acima do limite da API: o campo diz quanto passou e o primário desliga. */
export const Longo: Story = { args: { texto: 'a'.repeat(150) } }

export const Salvando: Story = { args: { texto: 'Cliente viaja até o dia 10', salvando: true } }

/** A API recusou: o diálogo continua aberto, com o texto e a mensagem acima do rodapé. */
export const Recusado: Story = {
	args: { texto: 'Cliente viaja até o dia 10', erro: 'Não foi possível concluir. Tente de novo.' },
}
