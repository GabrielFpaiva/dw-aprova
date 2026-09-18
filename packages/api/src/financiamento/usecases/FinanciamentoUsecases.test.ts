import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { EtapaProcesso, SituacaoNoApp } from '../enums'
import {
	MockProcessoCaixaRepository,
	MockRetornoCaixaRepository,
	MockSimulacaoRepository,
} from '../repositories'
import {
	AbrirProcessoCaixa,
	AvancarEtapaBancaria,
	ObterMeuFinanciamento,
	ObterProcesso,
	RegistrarEnvioACaixa,
	RegistrarRetorno,
	RegistrarSimulacao,
	ResolverPendencia,
} from './index'

const id = () => crypto.randomUUID()
const dono = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const numeros = {
	valorUnidade: '180000.00',
	rendaConsiderada: '3500.00',
	entrada: '10000.00',
	subsidio: '30000.00',
	fgts: '0.00',
	valorFinanciado: '145000.00',
	prazoMeses: 420,
	parcelaEstimada: '850.00',
}
describe('financiamento · usecases', () => {
	let ns: MockNegociacaoRepository,
		ps: MockProcessoCaixaRepository,
		ss: MockSimulacaoRepository,
		rs: MockRetornoCaixaRepository,
		n: Negociacao
	beforeEach(async () => {
		ns = new MockNegociacaoRepository()
		ps = new MockProcessoCaixaRepository(ns)
		ss = new MockSimulacaoRepository()
		rs = new MockRetornoCaixaRepository(ps, ns)
		n = Negociacao.criar({
			clienteId: id(),
			unidadeId: id(),
			interesseId: id(),
			corretorId: corretor.usuario.id,
			correspondenteId: dono.usuario.id,
		})
		await ns.save(n)
	})
	const abrir = () =>
		new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).execute(
			{ negociacaoId: n.id.value },
			dono,
		)
	const simular = (id: string) => new RegistrarSimulacao(ps, ns, ss).execute({ id, ...numeros }, dono)
	const analisar = async () => {
		const { id } = await abrir()
		await simular(id)
		await new RegistrarEnvioACaixa(ps, ns).execute({ id, protocolo: '123', enviadoEm: new Date() }, dono)
		await new AvancarEtapaBancaria(ps, ns).execute({ id }, dono)
		return id
	}
	const retorno = (id: string, tipo: string) =>
		new RegistrarRetorno(ps, ns, rs).execute(
			{ id, tipo, descricao: 'Resposta', recebidoEm: new Date() },
			dono,
		)
	it('abre e empurra a negociação; app sem simulação tem valores nulos', async () => {
		await abrir()
		expect((await ns.findById(n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect(
			await new ObterMeuFinanciamento(ps, ss).execute({}, { clienteId: n.clienteId.value }),
		).toMatchObject({ situacao: 'EM_ANDAMENTO', valorUnidade: null, entrada: null, parcelaEstimada: null })
	})
	it('não deixa outro correspondente ler nem gravar', async () => {
		const { id } = await abrir()
		const estranho = { usuario: { ...dono.usuario, id: crypto.randomUUID() } }
		await expect(new ObterProcesso(ps, ns, ss, rs).execute({ id }, estranho)).rejects.toThrow(
			'PROCESSO_NAO_ENCONTRADO',
		)
		await expect(new RegistrarSimulacao(ps, ns, ss).execute({ id, ...numeros }, estranho)).rejects.toThrow(
			'PROCESSO_NAO_ENCONTRADO',
		)
	})
	it('só volta à análise quando todas as exigências forem resolvidas', async () => {
		const id = await analisar()
		const a = await retorno(id, 'EXIGENCIA')
		const b = await retorno(id, 'EXIGENCIA')
		const resolver = new ResolverPendencia(ps, ns, rs)
		await resolver.execute({ id, retornoId: a.id }, corretor)
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.PENDENCIA)
		await resolver.execute({ id, retornoId: b.id }, dono)
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.EM_ANALISE)
		await expect(resolver.execute({ id, retornoId: b.id }, dono)).rejects.toThrow('PENDENCIA_JA_RESOLVIDA')
	})
	it('recusa não cancela a venda e o app enxerga o desfecho', async () => {
		const id = await analisar()
		await retorno(id, 'RECUSA')
		expect((await ns.findById(n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect(
			(await new ObterMeuFinanciamento(ps, ss).execute({}, { clienteId: n.clienteId.value })).situacao,
		).toBe(SituacaoNoApp.RECUSADO)
		await expect(simular(id)).rejects.toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
	})
	it('não anexa retorno de transição inválida', async () => {
		const { id } = await abrir()
		await expect(retorno(id, 'APROVACAO')).rejects.toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
		expect(await rs.listarDoProcesso(id)).toHaveLength(0)
	})
	it('app ignora clienteId recebido no corpo e exige a identidade do contexto', async () => {
		await abrir()
		const uc = new ObterMeuFinanciamento(ps, ss)
		await expect(uc.execute({ clienteId: n.clienteId.value })).rejects.toThrow('NAO_AUTENTICADO')
		await expect(uc.execute({ clienteId: n.clienteId.value }, { clienteId: id() })).rejects.toThrow(
			'PROCESSO_NAO_ENCONTRADO',
		)
	})
})
