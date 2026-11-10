import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { SHARED_REGISTRY } from '@shared/registry'
import type { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { InformarRenda } from './InformarRenda'

const CTX = { clienteId: CLIENTE_ID }

describe('o cliente declara a renda no app (task 29, frente 4)', () => {
	let bed: TestBed
	let informar: InformarRenda
	let clientes: ClienteRepository
	let jornadas: JornadaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		informar = bed.resolve(InformarRenda)
		clientes = bed.resolve(ClienteRepository)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		await informarContato({ nome: 'Maria da Silva', telefone: '83998765432' })
		const j = Jornada.create({ clienteId: CLIENTE_ID })
		j.liberadaSemConsulta()
		j.identidadeDecidida(true)
		await jornadas.save(j)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	/** Nome e telefone no cadastro: sem eles, toda tela é a do contato (task 119, D-2). */
	const informarContato = async (contato: { nome: string; telefone: string }) => {
		const cliente = await clientes.findById(CLIENTE_ID)
		if (!cliente) throw new Error('cliente do cenário não semeado')
		cliente.informarDados(contato)
		await clientes.save(cliente)
	}

	const semearJornadaEm = async (estado: EstadoJornada) => {
		const atual = (await jornadas.findByClienteId(CLIENTE_ID)) as Jornada
		await jornadas.save(
			Jornada.restore({ id: atual.id.value, clienteId: CLIENTE_ID, estado, documentosEnviados: 0 }),
		)
	}

	it('grava a renda no cliente e dá o passo da jornada', async () => {
		const r = await informar.execute({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 }, CTX)
		expect(r).toEqual({ estado: EstadoJornada.TIPO_RENDA_ESCOLHIDO, telaAtual: TelaId.DOCUMENTOS_CLT })
		expect((await clientes.findById(CLIENTE_ID))?.renda?.props()).toEqual({
			tipo: TipoRenda.FORMAL,
			valorMensalCentavos: 250000,
		})
		const [evento] = await eventosDe('informar_renda')
		expect(evento?.dados).toEqual({ de: null, para: { tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 } })
	})

	// task 119 (C-D1): a saída segue a regra do contato
	it('sem telefone no cadastro: grava a renda e devolve a tela do contato', async () => {
		await informarContato({ nome: 'Maria da Silva', telefone: '   ' })
		expect(await informar.execute({ tipo: TipoRenda.FORMAL }, CTX)).toEqual({
			estado: EstadoJornada.TIPO_RENDA_ESCOLHIDO,
			telaAtual: TelaId.DADOS_DE_CONTATO,
		})
	})

	// task 105: o informal manda o extrato pela entrada, e fica no passo dos documentos como o formal
	it('o informal fica em TIPO_RENDA_ESCOLHIDO: falta o extrato', async () => {
		expect((await informar.execute({ tipo: TipoRenda.INFORMAL }, CTX)).estado).toBe(
			EstadoJornada.TIPO_RENDA_ESCOLHIDO,
		)
	})

	it('antes da análise, trocar a renda só muda o cliente', async () => {
		await informar.execute({ tipo: TipoRenda.FORMAL }, CTX)
		const r = await informar.execute({ tipo: TipoRenda.INFORMAL }, CTX)
		expect(r.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		expect((await clientes.findById(CLIENTE_ID))?.renda?.tipo).toBe(TipoRenda.INFORMAL)
	})

	it('antes da identidade e depois da análise: TRANSICAO_INVALIDA, e a renda não muda', async () => {
		for (const estado of [
			EstadoJornada.PODE_CONTINUAR,
			EstadoJornada.EM_ANALISE,
			EstadoJornada.CONTA_LIBERADA,
		]) {
			await semearJornadaEm(estado)
			const erro = (await informar
				.execute({ tipo: TipoRenda.FORMAL }, CTX)
				.catch(e => e)) as BaseError<string>
			expect(erro.code).toBe('TRANSICAO_INVALIDA')
			expect((await clientes.findById(CLIENTE_ID))?.renda).toBeNull()
		}
	})

	it('valor acima do inteiro do banco é entrada inválida, nunca um 500 do Postgres', async () => {
		const erro = await informar
			.execute({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 2 ** 31 }, CTX)
			.catch(e => e)
		expect((erro as Error).name).toBe('ZodError')
	})
})
