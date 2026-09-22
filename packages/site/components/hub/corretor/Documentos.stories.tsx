import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { DocumentosDoCliente } from './Documentos'

const meta: Meta<typeof DocumentosDoCliente> = {
	title: 'Hub/Corretor/B09 Documentos',
	component: DocumentosDoCliente,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof DocumentosDoCliente> = {
	parameters: { fidelity: { pen: 'UpAcZ', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		cliente: 'Ana Paula Santos',
		resumo: '7 de 9 aprovados pelo correspondente',
		prazo: 'Acesso ativo enquanto a negociação estiver aberta',
		tipoEscolhido: 'Comprovante de residência',
		arquivo: null,
		documentos: [
			{
				tipo: 'RG_CPF',
				nome: 'RG e CPF',
				detalhe: 'Enviado no app · aprovado por Rodrigo Caldas em 14/08',
				situacao: 'APROVADO',
				acao: 'Abrir',
			},
			{
				tipo: 'COMPROVANTE_RENDA',
				nome: 'Comprovante de renda',
				detalhe: 'Enviado no app · aprovado em 14/08',
				situacao: 'APROVADO',
				acao: 'Abrir',
			},
			{
				tipo: 'CERTIDAO_ESTADO_CIVIL',
				nome: 'Certidão de estado civil',
				detalhe: 'Recebido por WhatsApp · anexado por você em 20/08',
				situacao: 'APROVADO',
				acao: 'Abrir',
			},
			{
				tipo: 'COMPROVANTE_RESIDENCIA',
				nome: 'Comprovante de residência',
				detalhe: 'Devolvido: ilegível · peça um novo ao cliente',
				situacao: 'CORRIGIR',
				acao: 'Anexar',
			},
			{
				tipo: 'EXTRATO_BANCARIO',
				nome: 'Extrato bancário',
				detalhe: 'Aguardando envio do cliente',
				situacao: 'PENDENTE',
				acao: 'Anexar',
			},
			{
				tipo: 'CERTIDAO_NASCIMENTO',
				nome: 'Certidão de nascimento',
				detalhe: 'Negociação anterior encerrada em 02/08 · acesso expirou em 01/09',
				situacao: 'SEM_ACESSO',
				acao: 'Pedir ao admin',
			},
		],
	},
}
