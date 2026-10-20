import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { SessaoDeIdentidade } from '@identidade/entities'
import { INSTANCE_REGISTRY } from '@identidade/registry'
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { Jornada } from '@jornada/entities'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { type MockProvaDeVidaProvider, ProvaDeVidaProvider } from '@shared/provaDeVida'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { AbrirSessaoDeIdentidade } from './AbrirSessaoDeIdentidade'

const CTX = { clienteId: CLIENTE_ID }
const ENTRADA = { consentimento: { versao: TERMOS_VIGENTES } }
const codigo = async (p: Promise<unknown>) => ((await p.catch(e => e)) as BaseError<string>).code
const recusada = (sessaoDidit: string) => {
	const s = SessaoDeIdentidade.abrir({
		clienteId: CLIENTE_ID,
		sessaoDidit,
		consentimentoVersao: TERMOS_VIGENTES,
		agora: new Date(),
	})
	s.decidir(
		{
			status: 'RECUSADA',
			resultado: 'ROSTO_NAO_CONFIRMADO',
			etapas: { documento: null, vida: null, rosto: null },
		},
		new Date(),
	)
	return s
}

describe('abrir a sessão de identidade', () => {
	let bed: TestBed
	let abrir: AbrirSessaoDeIdentidade
	let didit: MockProvaDeVidaProvider
	let sessoes: SessaoDeIdentidadeRepository
	let jornadas: JornadaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		abrir = bed.resolve(AbrirSessaoDeIdentidade)
		didit = bed.resolve(ProvaDeVidaProvider)
		sessoes = bed.resolve(SessaoDeIdentidadeRepository)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		didit.configurado = true
		didit.cenario = 'APROVADA'
		didit.abertas.length = 0
		const j = Jornada.create({ clienteId: CLIENTE_ID })
		j.liberadaSemConsulta()
		await jornadas.save(j)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('abre na Didit com o CPF do cliente e guarda a sessão com a versão do consentimento', async () => {
		const r = await abrir.execute(ENTRADA, CTX)
		expect(r.provedor).toBe('MOCK')
		expect(r.url).toStartWith('mock:')
		expect(didit.abertas).toEqual([
			{ clienteId: CLIENTE_ID, cpf: '52998224725', sessaoId: expect.any(String) },
		])
		const s = await sessoes.findUltimaDoCliente(CLIENTE_ID)
		expect(s?.props().consentimentoVersao).toBe(TERMOS_VIGENTES)
	})

	it('a auditoria diz se reaproveitou, e nunca leva CPF nem a URL', async () => {
		await abrir.execute(ENTRADA, CTX)
		const [evento] = await eventosDe('abrir_sessao_de_identidade')
		expect(evento?.dados).toEqual({ reaproveitada: false })
	})

	it('abrir de novo antes de terminar reaproveita a sessão: uma linha só (Review Focus 4)', async () => {
		const a = await abrir.execute(ENTRADA, CTX)
		const b = await abrir.execute(ENTRADA, CTX)
		expect(b.url).toBe(a.url)
		expect(await sessoes.countDoClienteDesde(CLIENTE_ID, new Date(Date.now() - 60_000))).toBe(1)
		const eventos = await eventosDe('abrir_sessao_de_identidade')
		expect(eventos.map(e => e.dados)).toEqual([{ reaproveitada: false }, { reaproveitada: true }])
	})

	it('sem a Didit configurada: PROVA_DE_VIDA_NAO_CONFIGURADA, e a Didit não é chamada', async () => {
		didit.configurado = false
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('PROVA_DE_VIDA_NAO_CONFIGURADA')
		expect(didit.abertas).toHaveLength(0)
	})

	/** Plano da frente 4, P17: a entrada aceita a anterior, mas o aceite do rosto exige a vigente. */
	it('consentimento da versão anterior (2026-10): TERMOS_DESATUALIZADOS na 04A', async () => {
		expect(await codigo(abrir.execute({ consentimento: { versao: '2026-10' } }, CTX))).toBe(
			'TERMOS_DESATUALIZADOS',
		)
		expect(didit.abertas).toHaveLength(0)
	})

	it('consentimento de outra versão: TERMOS_DESATUALIZADOS', async () => {
		expect(await codigo(abrir.execute({ consentimento: { versao: '2026-09' } }, CTX))).toBe(
			'TERMOS_DESATUALIZADOS',
		)
		expect(didit.abertas).toHaveLength(0)
	})

	it('jornada que não espera a identidade: TRANSICAO_INVALIDA', async () => {
		const j = (await jornadas.findByClienteId(CLIENTE_ID)) as Jornada
		j.identidadeDecidida(true)
		await jornadas.save(j)
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('TRANSICAO_INVALIDA')
		expect(didit.abertas).toHaveLength(0)
	})

	it('a Didit fora do ar: PROVA_DE_VIDA_INDISPONIVEL, e nada é gravado', async () => {
		didit.cenario = 'INDISPONIVEL'
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('PROVA_DE_VIDA_INDISPONIVEL')
		expect(await sessoes.findUltimaDoCliente(CLIENTE_ID)).toBeNull()
	})

	it('na sexta sessão nova em 24 h: PROVA_DE_VIDA_EM_EXCESSO, sem chamar a Didit e sem gravar', async () => {
		for (let i = 0; i < 5; i++) await sessoes.save(recusada(`d-${i}`))
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('PROVA_DE_VIDA_EM_EXCESSO')
		expect(didit.abertas).toHaveLength(0)
		expect(await sessoes.countDoClienteDesde(CLIENTE_ID, new Date(Date.now() - 60_000))).toBe(5)
	})

	it('no limite, a sessão inacabada ainda abre (é a mesma), e uma nova não', async () => {
		for (let i = 0; i < 4; i++) await sessoes.save(recusada(`d-${i}`))
		const quinta = await abrir.execute(ENTRADA, CTX)
		expect(await abrir.execute(ENTRADA, CTX)).toEqual(quinta)
		// a Didit decide a quinta: a próxima seria a sexta nova
		await didit.decisao(quinta.url.slice('mock:'.length))
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('PROVA_DE_VIDA_EM_EXCESSO')
	})
})
