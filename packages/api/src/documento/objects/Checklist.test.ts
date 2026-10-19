import { describe, expect, it } from 'bun:test'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import {
	checklistDoCliente,
	type DocumentoDoChecklist,
	documentosNaLista,
	foraDasVagas,
	foraDasVagasVisiveis,
	montarChecklist,
} from './Checklist'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

const um = (tipo: TipoDocumento) => ({ tipo, quantidade: 1 })

function doc(tipo: TipoDocumento) {
	return Documento.criar({
		clienteId: CLIENTE,
		negociacaoId: NEGOCIACAO,
		tipo,
		origem: OrigemDocumento.WHATSAPP,
		nomeArquivo: 'arquivo.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1000,
		anexadoPor: CORRETOR,
		tentativa: 1,
	})
}

describe('montarChecklist', () => {
	/**
	 * "Aguardando envio do cliente" é a AUSÊNCIA de linha, não um estado. Se algum dia alguém
	 * criar documento placeholder no início da negociação, este teste é o que explica por que
	 * não.
	 */
	it('tipo exigido sem documento vira item com documento nulo', () => {
		const itens = montarChecklist([um(TipoDocumento.RG_CPF), um(TipoDocumento.FGTS)], [], null)

		expect(itens).toHaveLength(2)
		expect(itens.every(i => i.documento === null)).toBe(true)
	})

	it('a ordem é a dos exigidos, não a de chegada dos documentos', () => {
		const itens = montarChecklist([um(TipoDocumento.RG_CPF), um(TipoDocumento.FGTS)], [], null)
		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF, TipoDocumento.FGTS])
	})

	it('a quantidade vira uma linha por vaga: dois contracheques, um chegou', () => {
		const chegou = doc(TipoDocumento.CONTRACHEQUE)
		const itens = montarChecklist([{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 }], [chegou], null)

		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.CONTRACHEQUE, TipoDocumento.CONTRACHEQUE])
		expect(itens.map(i => i.documento?.id.value ?? null)).toEqual([chegou.id.value, null])
	})

	it('documento de tipo fora dos exigidos não entra na checklist', () => {
		const itens = montarChecklist([um(TipoDocumento.RG_CPF)], [doc(TipoDocumento.CARTEIRA_TRABALHO)], null)
		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF])
	})

	it('preserva o documento mais recente quando há vivos do mesmo tipo', () => {
		const antigo = doc(TipoDocumento.RG_CPF)
		const recente = doc(TipoDocumento.RG_CPF)
		const [item] = montarChecklist([um(TipoDocumento.RG_CPF)], [recente, antigo], null)
		expect(item?.documento?.id.value).toBe(recente.id.value)
	})

	it('o devolvido já corrigido não ocupa a vaga do tipo — o item fica aguardando de novo', () => {
		const devolvido = doc(TipoDocumento.RG_CPF)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist([um(TipoDocumento.RG_CPF)], [devolvido], null)
		expect(item?.documento).toBeNull()
	})

	/** Anexo B, item 4: sem ele, a vaga dizia "aguardando envio do cliente" e o motivo sumia. */
	it('a devolução em aberto ocupa a vaga vazia, com o motivo', () => {
		const devolvido = doc(TipoDocumento.RG_CPF)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist(
			[um(TipoDocumento.RG_CPF)],
			[devolvido],
			null,
			new Set([devolvido.id.value]),
		)
		expect(item?.documento?.id.value).toBe(devolvido.id.value)
		expect(item?.documento?.motivoDevolucao).toBe('ilegível')
	})

	it('o vivo ocupa a vaga antes da devolução em aberto: dois contracheques, um chegou e outro foi devolvido', () => {
		const chegou = doc(TipoDocumento.CONTRACHEQUE)
		const devolvido = doc(TipoDocumento.CONTRACHEQUE)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'mês errado')

		const itens = montarChecklist(
			[{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 }],
			[devolvido, chegou],
			null,
			new Set([devolvido.id.value]),
		)
		expect(itens.map(i => i.documento?.id.value ?? null)).toEqual([chegou.id.value, devolvido.id.value])
	})

	it('a devolução em aberto de outra negociação não ocupa a vaga da ativa', () => {
		const devolvido = doc(TipoDocumento.RG_CPF)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist(
			[um(TipoDocumento.RG_CPF)],
			[devolvido],
			'5c8e2a41-7d3b-4f69-8a10-2e6d9b4c1f73',
			new Set([devolvido.id.value]),
		)
		expect(item?.documento).toBeNull()
	})
})

describe('montarChecklist · o recorte da negociação ativa', () => {
	it('com negociação ativa, documento de outra negociação não ocupa a vaga; o do onboarding ocupa', () => {
		const deOutra = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: '5c8e2a41-7d3b-4f69-8a10-2e6d9b4c1f73',
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: CORRETOR,
			tentativa: 1,
		})
		const doOnboarding = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: null,
			tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'conta.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: null,
			tentativa: 1,
		})

		const itens = montarChecklist(
			[um(TipoDocumento.RG_CPF), um(TipoDocumento.COMPROVANTE_RESIDENCIA)],
			[deOutra, doOnboarding],
			NEGOCIACAO,
		)

		expect(itens.map(i => i.documento?.id.value ?? null)).toEqual([null, doOnboarding.id.value])
	})
})

describe('foraDasVagas', () => {
	/**
	 * A regra pode mudar para o cliente (a renda trocou de formal para informal), o cliente pode ter
	 * mais do que as vagas pedem, ou documento de negociação anterior. O que existe não pode sumir:
	 * o arquivo está no storage e alguém o anexou.
	 */
	it('traz cada documento vivo que não ocupou vaga, sem juntar por tipo', () => {
		const a = doc(TipoDocumento.CONTRACHEQUE)
		const b = doc(TipoDocumento.CONTRACHEQUE)
		const rg = doc(TipoDocumento.RG_CPF)
		const vagas = montarChecklist([um(TipoDocumento.RG_CPF)], [a, rg, b], null)

		expect(foraDasVagas(vagas, [a, rg, b]).map(i => i.documento?.id.value)).toEqual([a.id.value, b.id.value])
	})

	it('o excedente de um tipo pedido vai para fora', () => {
		const [um1, um2] = [doc(TipoDocumento.RG_CPF), doc(TipoDocumento.RG_CPF)]
		const vagas = montarChecklist([um(TipoDocumento.RG_CPF)], [um1, um2], null)
		expect(foraDasVagas(vagas, [um1, um2]).map(i => i.documento?.id.value)).toEqual([um2.id.value])
	})

	it('o devolvido já corrigido não aparece', () => {
		const devolvido = doc(TipoDocumento.CARTEIRA_TRABALHO)
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')
		expect(foraDasVagas([], [devolvido])).toEqual([])
	})

	/**
	 * Review do Codex na #174: o FGTS devolvido saía da B09 (tipo sem vaga desde a task 57), e a
	 * tarefa de correção da fila do dia levava a uma B09 sem a linha. A devolução em aberto de um tipo
	 * sem vaga é a única linha que diz o que corrigir.
	 */
	it('a devolução em aberto de um tipo que nenhuma leva pede fica, para o corretor corrigir', () => {
		const fgts = doc(TipoDocumento.FGTS)
		fgts.confirmarEnvio()
		fgts.devolver(CORRETOR, 'ilegível')
		expect(foraDasVagas([], [fgts], new Set([fgts.id.value])).map(i => i.documento?.id.value)).toEqual([
			fgts.id.value,
		])
	})

	/**
	 * Revisão independente da #174: IR e comprovante de renda genérico também não têm leva, mas o anexo
	 * os recusa (`aceitaAnexo`). A linha "Corrigir" deles não teria como ser corrigida.
	 */
	it('a devolução em aberto de um tipo que o anexo recusa (IR) não aparece', () => {
		const ir = doc(TipoDocumento.IMPOSTO_RENDA)
		ir.confirmarEnvio()
		ir.devolver(CORRETOR, 'ilegível')
		expect(foraDasVagas([], [ir], new Set([ir.id.value]))).toEqual([])
	})

	/** Task 105: o casado anexou a certidão de nascimento; ela não é a da vaga, e a devolução fica para corrigir. */
	it('a devolução em aberto de um tipo das levas sem vaga neste checklist fica, para o corretor corrigir', () => {
		const nascimento = doc(TipoDocumento.CERTIDAO_NASCIMENTO)
		nascimento.confirmarEnvio()
		nascimento.devolver(CORRETOR, 'é a certidão de casamento que vale')
		const abertas = new Set([nascimento.id.value])
		const vagas = montarChecklist([um(TipoDocumento.CERTIDAO_ESTADO_CIVIL)], [nascimento], null, abertas)
		expect(foraDasVagas(vagas, [nascimento], abertas).map(i => i.documento?.id.value)).toEqual([
			nascimento.id.value,
		])
	})

	it('a devolução em aberto de um tipo das levas não sobra para fora: a vaga é quem a mostra', () => {
		const [c2, c1] = [doc(TipoDocumento.CONTRACHEQUE), doc(TipoDocumento.CONTRACHEQUE)]
		c1.confirmarEnvio()
		c1.devolver(CORRETOR, 'ilegível')
		const vagas = montarChecklist([um(TipoDocumento.CONTRACHEQUE)], [c2, c1], null, new Set([c1.id.value]))
		expect(foraDasVagas(vagas, [c2, c1], new Set([c1.id.value]))).toEqual([])
	})
})

/** O documento como a leitura do Hub o monta das linhas do banco. */
const linha = (
	id: string,
	tipo: TipoDocumento,
	negociacaoId: string | null,
	estaVivo = true,
): DocumentoDoChecklist => ({
	id: { value: id },
	tipo,
	negociacaoId: negociacaoId ? { value: negociacaoId } : null,
	estaVivo,
})

/**
 * Anexo B, item 28: com negociação aberta, os documentos da negociação anterior viravam linhas
 * "Pendente" repetidas para o corretor. O filtro morava no site; veio para cá na task 54.
 */
describe('foraDasVagasVisiveis', () => {
	const ATIVA = 'neg-ativa'
	const item = (d: DocumentoDoChecklist) => ({ tipo: d.tipo, documento: d })

	it('os de fora das vagas que são de outra negociação saem; os do onboarding e da ativa ficam', () => {
		const anterior = item(linha('a', TipoDocumento.RG_CPF, 'neg-velha'))
		const onboarding = item(linha('b', TipoDocumento.RG_CPF, null))
		const daAtiva = item(linha('c', TipoDocumento.RG_CPF, ATIVA))
		expect(foraDasVagasVisiveis([anterior, onboarding, daAtiva], ATIVA, [TipoDocumento.RG_CPF])).toEqual([
			onboarding,
			daAtiva,
		])
	})

	/** Review da #133: só sai o que a vaga vazia repete. */
	it('o de outra negociação sem vaga no checklist atual continua', () => {
		const carteira = item(linha('a', TipoDocumento.CARTEIRA_TRABALHO, 'neg-velha'))
		const irpf = item(linha('b', TipoDocumento.IMPOSTO_RENDA, 'neg-velha'))
		const rg = item(linha('c', TipoDocumento.RG_CPF, 'neg-velha'))
		expect(
			foraDasVagasVisiveis([carteira, irpf, rg], ATIVA, [TipoDocumento.RG_CPF, TipoDocumento.CONTRACHEQUE]),
		).toEqual([carteira, irpf])
	})

	it('sem negociação ativa, nada sai', () => {
		const anterior = item(linha('a', TipoDocumento.RG_CPF, 'neg-velha'))
		expect(foraDasVagasVisiveis([anterior], null, [TipoDocumento.RG_CPF])).toEqual([anterior])
	})
})

/**
 * Task 54: a contagem da aba Documentos somava todo vivo e toda devolução aberta, e a lista mostrava
 * outra coisa. As duas saem de `checklistDoCliente` agora.
 */
describe('checklistDoCliente e documentosNaLista', () => {
	const ATIVA = 'neg-ativa'
	const C = TipoDocumento.CONTRACHEQUE

	it('a devolução aberta que não cabe em vaga não conta: as duas vagas de contracheque estão cheias', () => {
		const documentos = [
			linha('c4', C, null),
			linha('c3', C, null),
			linha('c2', C, null),
			linha('c1', C, null, false),
		]
		const checklist = checklistDoCliente({
			renda: TipoRenda.FORMAL,
			estadoCivil: null,
			documentos,
			negociacaoAtivaId: ATIVA,
			abertas: new Set(['c1']),
			veTudo: true,
		})
		// c4 e c3 nas vagas, c2 fora delas; c1 devolvido não aparece
		expect(documentosNaLista(checklist)).toBe(3)
	})

	it('a devolução aberta numa vaga livre conta, como a linha "Corrigir"', () => {
		const checklist = checklistDoCliente({
			renda: TipoRenda.FORMAL,
			estadoCivil: null,
			documentos: [linha('c2', C, ATIVA), linha('c1', C, ATIVA, false)],
			negociacaoAtivaId: ATIVA,
			abertas: new Set(['c1']),
			veTudo: true,
		})
		expect(documentosNaLista(checklist)).toBe(2)
	})

	it('o corretor não conta o de negociação anterior que a vaga atual já pede; o Gerente conta', () => {
		const dados = {
			renda: TipoRenda.FORMAL,
			estadoCivil: null,
			documentos: [
				linha('rg', TipoDocumento.RG_CPF, ATIVA),
				linha('rg-velho', TipoDocumento.RG_CPF, 'neg-velha'),
			],
			negociacaoAtivaId: ATIVA,
			abertas: new Set<string>(),
		}
		expect(documentosNaLista(checklistDoCliente({ ...dados, veTudo: true }))).toBe(2)
		expect(documentosNaLista(checklistDoCliente({ ...dados, veTudo: false }))).toBe(1)
	})

	/** Task 105: o FGTS do informal é um tipo das levas sem vaga para ele; a devolução segue com a linha "Corrigir". */
	it('a devolução aberta de um tipo que a leva deste cliente não pede aparece e conta, como a linha "Corrigir"', () => {
		const checklist = checklistDoCliente({
			renda: TipoRenda.INFORMAL,
			estadoCivil: null,
			documentos: [linha('f1', TipoDocumento.FGTS, ATIVA, false)],
			negociacaoAtivaId: ATIVA,
			abertas: new Set(['f1']),
			veTudo: false,
		})
		expect(checklist.outros.map(i => i.documento?.id.value)).toEqual(['f1'])
		expect(documentosNaLista(checklist)).toBe(1)
	})

	it('com carteira assinada, a devolução aberta do FGTS ocupa a vaga dele na segunda leva', () => {
		const checklist = checklistDoCliente({
			renda: TipoRenda.FORMAL,
			estadoCivil: null,
			documentos: [linha('f1', TipoDocumento.FGTS, ATIVA, false)],
			negociacaoAtivaId: ATIVA,
			abertas: new Set(['f1']),
			veTudo: false,
		})
		const segunda = checklist.levas.find(l => l.leva === 'SEGUNDA')
		expect(segunda?.vagas.map(v => [v.tipo, v.documento?.id.value ?? null])).toEqual([
			[TipoDocumento.FGTS, 'f1'],
		])
		expect(checklist.outros).toEqual([])
	})

	it('a segunda leva do casado com carteira assinada: a certidão de estado civil e o FGTS', () => {
		const checklist = checklistDoCliente({
			renda: TipoRenda.FORMAL,
			estadoCivil: EstadoCivil.CASADO,
			documentos: [],
			negociacaoAtivaId: null,
			abertas: new Set(),
			veTudo: true,
		})
		expect(checklist.levas.find(l => l.leva === 'SEGUNDA')?.vagas.map(v => v.tipo)).toEqual([
			TipoDocumento.CERTIDAO_ESTADO_CIVIL,
			TipoDocumento.FGTS,
		])
	})

	it('a vaga vazia não conta', () => {
		const checklist = checklistDoCliente({
			renda: TipoRenda.FORMAL,
			estadoCivil: EstadoCivil.SOLTEIRO,
			documentos: [],
			negociacaoAtivaId: null,
			abertas: new Set(),
			veTudo: true,
		})
		// Renda formal, solteiro: RG, comprovante e dois contracheques; certidão de nascimento e FGTS (task 105).
		expect(checklist.levas.flatMap(l => l.vagas)).toHaveLength(6)
		expect(documentosNaLista(checklist)).toBe(0)
	})
})
