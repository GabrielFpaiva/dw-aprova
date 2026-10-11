import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { eventoNaAba, interesseNaAba, visitaNaAba } from '@/lib/hub/abasDeLeitura'
import { AbaHistorico, AbaInteresses, AbaVisitas } from '../AbasDeLeitura'
import { Cliente } from './Cliente'
import { Padrao } from './Cliente.stories'

/**
 * As abas Interesses, Visitas e Histórico do cliente (D05, B16). Os interesses são medidos na D05 (FZBr5, task 36); Visitas e Histórico seguem fora da régua.
 * O conteúdo é montado com o catálogo.
 */
const meta: Meta<typeof Cliente> = {
	title: 'Hub/Admin/A04 Cliente · abas de leitura',
	component: Cliente,
	parameters: { layout: 'fullscreen' },
}
export default meta

const em = (dia: string, hora = '10:00') => new Date(`2026-08-${dia}T${hora}:00-03:00`)

export const Interesses: StoryObj<typeof Cliente> = {
	args: {
		...Padrao.args,
		abaAtiva: 'INTERESSES',
		conteudoDaAba: (
			<AbaInteresses
				interesses={[
					{
						estado: 'RECEBIDO' as const,
						unidade: 'Reserva do Vale · T3 · 102',
						metragem: '55.00',
						valor: '250000.00',
					},
					{
						estado: 'CONVERTIDO' as const,
						unidade: 'Reserva do Vale · T2 · 704',
						metragem: '78.00',
						valor: '342000.00',
					},
					{
						estado: 'NAO_SELECIONADO' as const,
						unidade: 'Vista Norte · T1 · 1104',
						metragem: '61.00',
						valor: '281000.00',
					},
				].map((i, n) =>
					interesseNaAba({
						...i,
						id: `i${n}`,
						unidadeId: `u${n}`,
						desdeEm: em(String(20 - n * 4)),
						atualizadoEm: em('20'),
						corretor: 'Marina Souza',
					}),
				)}
			/>
		),
	},
}

export const Visitas: StoryObj<typeof Cliente> = {
	args: {
		...Padrao.args,
		abaAtiva: 'VISITAS',
		conteudoDaAba: (
			<AbaVisitas
				subtitulo="Todas as visitas do cliente, da mais nova"
				visitas={[
					visitaNaAba({
						id: 'v1',
						unidade: 'Reserva do Vale · T3 · 102',
						inicioEm: em('22', '09:00'),
						fimEm: em('22', '10:00'),
						local: 'No imóvel',
						estado: 'CANCELADA',
						motivo: 'Cliente viajou',
						remarcacoes: 0,
						corretor: 'Marina Souza',
					}),
					visitaNaAba({
						id: 'v2',
						unidade: 'Reserva do Vale · T2 · 704',
						inicioEm: em('16', '15:00'),
						fimEm: em('16', '16:00'),
						local: 'Stand de vendas',
						estado: 'REALIZADA',
						motivo: null,
						remarcacoes: 1,
						corretor: 'Marina Souza',
					}),
				]}
			/>
		),
	},
}

export const Historico: StoryObj<typeof Cliente> = {
	args: {
		...Padrao.args,
		abaAtiva: 'HISTORICO',
		conteudoDaAba: (
			<AbaHistorico
				subtitulo="Tudo o que foi feito com este cliente, do mais recente"
				total={41}
				eventos={[
					{ acao: 'avancar_etapa', dados: { de: 'INICIADA', para: 'FINANCIAMENTO_EM_ANDAMENTO' }, dia: '23' },
					{ acao: 'devolver_documento', dados: { tipo: 'RG_CPF', motivo: 'Foto borrada' }, dia: '21' },
					{
						acao: 'registrar_desfecho_da_visita',
						dados: { compareceu: true, estado: 'REALIZADA' },
						dia: '16',
					},
					{ acao: 'registrar_interesse', dados: { estado: 'RECEBIDO' }, dia: '12', cliente: true },
				].map((e, n) =>
					eventoNaAba({
						id: `e${n}`,
						em: em(e.dia, '14:32'),
						acao: e.acao,
						entidade: 'interesse',
						entidadeId: 'x',
						autorTipo: e.cliente ? 'CLIENTE' : 'USUARIO',
						autor: e.cliente ? null : 'Marina Souza',
						papel: e.cliente ? null : 'CORRETOR',
						dados: e.dados,
					}),
				)}
			/>
		),
	},
}
