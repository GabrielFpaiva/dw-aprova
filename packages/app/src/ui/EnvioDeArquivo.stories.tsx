import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AcaoDeEnvio, EnvioDeArquivo } from './EnvioDeArquivo'

/**
 * O envio de arquivo da frente 4 (a 31 reusa). Sem alvo no pen: o desenho de cada tela (05C, 05E, 20.1) é medido na
 * tela que o usa.
 */
const meta: Meta<typeof AcaoDeEnvio> = {
	title: 'Componentes/Envio de arquivo',
	component: AcaoDeEnvio,
	parameters: { quadro: false },
	args: { rotulo: 'Enviar', aoTocar: () => {} },
	decorators: [
		Story => (
			<div className="w-97.5 bg-bg-warm p-6">
				<Story />
			</div>
		),
	],
}
export default meta

type Story = StoryObj<typeof AcaoDeEnvio>

export const AEnviar: Story = {}
export const Enviando: Story = { args: { ocupado: true } }
export const ComErro: Story = { args: { erro: 'O arquivo passa do limite de 10 MB. Envie um menor.' } }
export const EnviarDeNovo: Story = { args: { rotulo: 'Enviar de novo' } }

/** O componente ligado, com uma API de mentira que demora 2 s e confirma: escolha um PDF ou uma foto. */
export const Ligado: Story = {
	render: () => (
		<QueryClientProvider client={new QueryClient()}>
			<EnvioDeArquivo
				rotulo="Enviar"
				funcoes={{
					iniciar: async () => {
						await new Promise(r => setTimeout(r, 2000))
						return { documentoId: 'd1', uploadUrl: 'data:,' }
					},
					confirmar: async () => {},
				}}
				aoConcluir={() => {}}
			/>
		</QueryClientProvider>
	),
}
