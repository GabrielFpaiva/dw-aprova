import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	agirNaPreAprovacao,
	destinoDeAtribuirCorretor,
	estadoDoBloco,
	type LinhaDaFilaLida,
	linhasDaFila,
	linhasDaPreAprovacao,
	mensagemDaPreAprovacao,
	type PreAprovacaoLida,
	subtituloDasPreAprovacoes,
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

	it('as recusas de linha velha viram frase; a tela já relida não manda atualizar', () => {
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'PRE_APROVACAO_NAO_ESTA_EM_ANALISE'))).toBe(
			'A pré-aprovação já mudou.',
		)
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'TRANSICAO_DE_DOCUMENTO_INVALIDA'))).toBe(
			'Esse documento já foi revisado.',
		)
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'DOCUMENTO_FORA_DA_PRE_APROVACAO'))).toBe(
			'Esse documento não está mais na pré-aprovação.',
		)
		// a releitura falhou: a tela segue velha, e aí sim pede para atualizar
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'TRANSICAO_INVALIDA'), false)).toBe(
			'A pré-aprovação já mudou. Atualize a página.',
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
			['rg', 'Documento de identidade', 'Rosto comparado no celular do cliente em 16/10'],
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

describe('a fila das pré-aprovações (task 29, frente 4, UDoEj)', () => {
	const item = (p: Partial<LinhaDaFilaLida>): LinhaDaFilaLida => ({
		clienteId: 'c1',
		nome: 'Ana Paula Santos',
		enviadaEm: dia(18),
		aguardando: 3,
		semCorretor: false,
		leadId: null,
		...p,
	})

	it('cada linha leva à ficha, com "enviada em" e os documentos aguardando', () => {
		expect(linhasDaFila([item({})])).toEqual([
			{
				id: 'c1',
				iniciais: 'AS',
				titulo: 'Ana Paula Santos',
				quando: 'enviada em 18/10',
				selo: { tom: 'info', rotulo: '3 aguardando' },
				href: '/dwhub/clientes/c1',
			},
		])
	})

	it('sem nome, "Cliente sem nome"; nada aguardando é o cliente que reenvia', () => {
		const [linha] = linhasDaFila([item({ nome: null, aguardando: 0 })])
		expect(linha?.titulo).toBe('Cliente sem nome')
		expect(linha?.selo).toEqual({ tom: 'neutro', rotulo: 'Esperando o cliente' })
	})

	it('o cliente sem corretor pede a atribuição (J1)', () => {
		const [linha] = linhasDaFila([item({ semCorretor: true, leadId: 'l1' })])
		expect(linha?.selo).toEqual({ tom: 'warn', rotulo: 'Atribuir corretor' })
	})

	it('o subtítulo conta os clientes, no singular e no plural; o do Gerente não diz "sua"', () => {
		expect(subtituloDasPreAprovacoes(3, 'CORRETOR')).toBe('3 clientes do app esperando a sua revisão')
		expect(subtituloDasPreAprovacoes(1, 'CORRETOR')).toBe('1 cliente do app esperando a sua revisão')
		expect(subtituloDasPreAprovacoes(2, 'GERENTE')).toBe('2 clientes do app em pré-aprovação')
	})

	/**
	 * Task 63 + 118: o destino busca o lead pelo nome, sem o recorte `SEM_CORRETOR`. A API lê esse recorte como
	 * `coalesce(cliente.corretor_id, lead.responsavel_id) is null`: o lead do cliente cuja carteira é de uma
	 * Gerente (que a ficha também chama de "sem corretor") tem responsável e ficaria de fora, em lista vazia.
	 */
	it('o "Atribuir corretor" leva aos leads pelo nome do cliente, sem o recorte "sem corretor"', () => {
		expect(destinoDeAtribuirCorretor('Ana Paula')).toBe('/dwhub/leads/lista?busca=Ana+Paula')
		expect(destinoDeAtribuirCorretor(null)).toBe('/dwhub/leads/lista')
		expect(destinoDeAtribuirCorretor('Ana Paula')).not.toContain('SEM_CORRETOR')
	})
})

describe('o motivo curto da devolução, da recusa e da liberação', () => {
	it('a API pede ao menos 3 letras: a recusa dela vira frase', () => {
		expect(mensagemDaPreAprovacao(new ErroDaApi(400, 'ENTRADA_INVALIDA'))).toBe(
			'Escreva o motivo com pelo menos 3 letras.',
		)
		expect(mensagemDaPreAprovacao(new ErroDaApi(422, 'MOTIVO_DE_DEVOLUCAO_OBRIGATORIO'))).toBe(
			'Escreva o motivo com pelo menos 3 letras.',
		)
	})
})

/**
 * Review da #312 (P2): o 409 de linha velha (a recusa do Gerente, a conferência da outra aba) deixava o diálogo aberto
 * e a linha velha na tela, e cada clique repetia o 409.
 */
describe('a ação do bloco e a recusa de linha velha', () => {
	const recusa = (codigo: string) => () => Promise.reject(new ErroDaApi(409, codigo))

	it('o 409 de linha velha relê o bloco, fecha o diálogo e deixa o erro no bloco relido', async () => {
		let relidas = 0
		const r = await agirNaPreAprovacao(recusa('PRE_APROVACAO_NAO_ESTA_EM_ANALISE'), async () => {
			relidas++
			return true
		})
		expect(relidas).toBe(1)
		expect(r).toEqual({ ok: false, fecharDialogo: true, erro: 'A pré-aprovação já mudou.' })
	})

	it('cada código de linha velha fecha o diálogo', async () => {
		for (const codigo of [
			'PRE_APROVACAO_NAO_ESTA_EM_ANALISE',
			'DOCUMENTO_FORA_DA_PRE_APROVACAO',
			'TRANSICAO_DE_DOCUMENTO_INVALIDA',
			'TRANSICAO_INVALIDA',
			'DOCUMENTO_NAO_ENCONTRADO',
		]) {
			const r = await agirNaPreAprovacao(recusa(codigo), async () => true)
			expect(r.ok ? null : r.fecharDialogo).toBe(true)
		}
	})

	it('a releitura que falha (ou lança) fecha assim mesmo, e o texto manda atualizar', async () => {
		const falhou = await agirNaPreAprovacao(recusa('TRANSICAO_DE_DOCUMENTO_INVALIDA'), async () => false)
		expect(falhou).toEqual({
			ok: false,
			fecharDialogo: true,
			erro: 'Esse documento já foi revisado. Atualize a página.',
		})
		const lancou = await agirNaPreAprovacao(recusa('TRANSICAO_DE_DOCUMENTO_INVALIDA'), () =>
			Promise.reject(new Error('rede')),
		)
		expect(lancou.ok ? null : lancou.fecharDialogo).toBe(true)
	})

	it('o motivo curto deixa o diálogo aberto, sem reler, para corrigir o texto', async () => {
		let relidas = 0
		const r = await agirNaPreAprovacao(
			() => Promise.reject(new ErroDaApi(400, 'ENTRADA_INVALIDA')),
			async () => {
				relidas++
				return true
			},
		)
		expect(relidas).toBe(0)
		expect(r).toEqual({ ok: false, fecharDialogo: false, erro: 'Escreva o motivo com pelo menos 3 letras.' })
	})

	it('no sucesso, relê antes de devolver', async () => {
		let relidas = 0
		const r = await agirNaPreAprovacao(
			async () => ({}),
			async () => {
				relidas++
				return true
			},
		)
		expect(relidas).toBe(1)
		expect(r).toEqual({ ok: true })
	})
})
