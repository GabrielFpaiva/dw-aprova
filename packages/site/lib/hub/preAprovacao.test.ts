import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	estadoDoBloco,
	linhasDaPreAprovacao,
	mensagemDaPreAprovacao,
	type PreAprovacaoLida,
} from './preAprovacao'

const dia = (d: number) => new Date(Date.UTC(2026, 9, d, 15))
const doc = (p: Partial<PreAprovacaoLida['documentos'][number]>): PreAprovacaoLida['documentos'][number] => ({
	id: 'd',
	tipo: 'CONTRACHEQUE',
	situacao: 'AGUARDANDO_REVISAO',
	nomeArquivo: 'a.pdf',
	enviadoEm: dia(18),
	motivoDevolucao: null,
	conferidoPeloCorretorEm: null,
	...p,
})
const leitura = (p: Partial<PreAprovacaoLida>): PreAprovacaoLida => ({
	clienteId: 'c',
	nome: 'Maria',
	estado: 'EM_ANALISE',
	documentos: [],
	devolvidos: [],
	recusa: null,
	enviadaEm: null,
	podeRevisar: true,
	podeRecusar: true,
	podeLiberar: false,
	semCorretor: false,
	leadId: null,
	...p,
})

describe('o bloco da pré-aprovação', () => {
	it('aparece em análise e na recusa; some no resto e sem leitura', () => {
		expect(estadoDoBloco(leitura({}))).toBe('EM_ANALISE')
		expect(estadoDoBloco(leitura({ estado: 'RECUSADA' }))).toBe('RECUSADA')
		expect(estadoDoBloco(leitura({ estado: 'CONTA_LIBERADA' }))).toBeNull()
		expect(estadoDoBloco(null)).toBeNull()
	})

	it('as recusas da API viram frase', () => {
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'PRE_APROVACAO_NAO_ESTA_EM_ANALISE'))).toBe(
			'A pré-aprovação já mudou. Atualize a página.',
		)
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'TRANSICAO_DE_DOCUMENTO_INVALIDA'))).toBe(
			'Esse documento já foi revisado. Atualize a página.',
		)
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'DOCUMENTO_FORA_DA_PRE_APROVACAO'))).toBe(
			'Esse documento não está mais na pré-aprovação. Atualize a página.',
		)
	})

	/** O desenho (`y2F4k`): a identidade, os contracheques do mais recente ao anterior, o extrato e o comprovante. */
	it('as linhas na ordem do desenho, com o nome de cada vaga e o que dizer dela', () => {
		const linhas = linhasDaPreAprovacao(
			leitura({
				documentos: [
					doc({ id: 'cr', tipo: 'COMPROVANTE_RESIDENCIA' }),
					doc({
						id: 'c1',
						enviadoEm: dia(17),
						situacao: 'DEVOLVIDO',
						motivoDevolucao: 'A foto ficou cortada',
					}),
					doc({ id: 'rg', tipo: 'RG_CPF', enviadoEm: dia(16) }),
					doc({ id: 'c2', enviadoEm: dia(18) }),
				],
			}),
		)
		expect(linhas.map(l => [l.id, l.nome, l.detalhe])).toEqual([
			['rg', 'Documento de identidade', 'Conferido pela Didit em 16/10 (documento e rosto)'],
			['c2', 'Contracheque mais recente', 'Enviado pelo app em 18/10'],
			['c1', 'Contracheque anterior', 'Devolvido: a foto ficou cortada. O cliente reenvia pelo app.'],
			['cr', 'Comprovante de residência', 'Enviado pelo app em 18/10'],
		])
	})

	/** O "Aprovar" do corretor só confere (o Gabriel, sobre a #297): o documento segue esperando o correspondente. */
	it('o selo diz aguardando, conferido, aprovado ou devolvido, e só o que aguarda tem revisão', () => {
		const [aguardando, conferido, aprovado, devolvido] = linhasDaPreAprovacao(
			leitura({
				documentos: [
					doc({ id: 'a', tipo: 'RG_CPF' }),
					doc({ id: 'b', enviadoEm: dia(18), conferidoPeloCorretorEm: dia(19) }),
					doc({ id: 'c', enviadoEm: dia(17), situacao: 'APROVADO' }),
					doc({ id: 'd', tipo: 'COMPROVANTE_RESIDENCIA', situacao: 'DEVOLVIDO', motivoDevolucao: 'Vencido' }),
				],
			}),
		)
		expect([aguardando, conferido, aprovado, devolvido].map(l => [l?.selo.rotulo, l?.revisavel])).toEqual([
			['Aguardando', true],
			['Conferido', false],
			['Aprovado', false],
			['Devolvido', false],
		])
	})
})
