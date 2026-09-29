import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { DialogoDeEnvio } from './DialogoDeEnvio'
import { Processo } from './Processo'
import { Padrao as ProcessoPadrao } from './Processo.stories'

/**
 * C02 · Registrar envio ao banco, sobre a C02 em "Aguardando assinatura". Sem nó no pen (lacuna 8 da
 * spec da C02), então sem `parameters.fidelity`.
 */
const meta: Meta<typeof DialogoDeEnvio> = {
	title: 'Hub/Correspondente/C02 Registrar envio',
	component: DialogoDeEnvio,
	parameters: { layout: 'fullscreen' },
	render: args => (
		<>
			<Processo
				{...(ProcessoPadrao.args as Parameters<typeof Processo>[0])}
				processo={{
					titulo: 'Ana Paula Santos',
					iniciais: 'AS',
					situacao: { rotulo: 'Aguardando assinatura há 2 dias', tom: 'warn' },
					dados:
						'Reserva do Vale · T2 · 704  ·  corretora Marina Souza  ·  contato com o cliente é sempre por ela',
				}}
				acoes={['REGISTRAR_ENVIO']}
				etapas={[
					{
						titulo: 'Documentos recebidos',
						detalhe: '19/09 · 7 arquivos anexados por Marina Souza',
						estado: 'feito',
					},
					{ titulo: 'Simulação', detalhe: '22/09 · parcela estimada de R$ 1.847', estado: 'feito' },
					{ titulo: 'Aguardando assinatura', detalhe: '27/09', estado: 'atual' },
					{ titulo: 'Documentação enviada', detalhe: '—', estado: 'futuro' },
					{ titulo: 'Em análise', detalhe: '—', estado: 'futuro' },
					{ titulo: 'Conformidade', detalhe: '—', estado: 'futuro' },
				]}
			/>
			<DialogoDeEnvio {...args} />
		</>
	),
	args: { protocolo: '', data: '29/09/2026' },
}
export default meta

type Story = StoryObj<typeof DialogoDeEnvio>

/** Aberto: protocolo vazio, a data de hoje. */
export const Padrao: Story = {}

export const Preenchido: Story = { args: { protocolo: '2026-0841' } }

export const Salvando: Story = { args: { protocolo: '2026-0841', salvando: true } }

/** A validação do diálogo aponta o campo, antes de chamar a API. */
export const DataNoFuturo: Story = {
	args: {
		protocolo: '2026-0841',
		data: '30/09/2026',
		erroNoCampo: { campo: 'data', texto: 'A data do envio não pode ser depois de hoje.' },
	},
}

export const SemProtocolo: Story = {
	args: { erroNoCampo: { campo: 'protocolo', texto: 'Escreva o protocolo que o banco deu ao envio.' } },
}

/** A API recusou: o diálogo continua aberto, com o que foi digitado e a mensagem acima do rodapé. */
export const ProtocoloJaUsado: Story = {
	args: {
		protocolo: '2026-0841',
		erro: 'Esse protocolo já está registrado em outro processo. Confira o número que o banco deu.',
	},
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: Story = {
	args: Preenchido.args,
	parameters: { movimento: true },
}
