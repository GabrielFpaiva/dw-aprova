// packages/api/src/identificacao/usecases/InformarContato.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { DesafioDeIdentificacao } from '@identificacao/entities'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { DesafioRepository } from '@identificacao/repositories'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatch, tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { InformarContato } from './InformarContato'
import { ReenviarCodigo } from './ReenviarCodigo'

const codigoDo = async (p: Promise<unknown>) =>
	((await tryCatchAsync(() => p)).error as { code?: string } | null)?.code

describe('InformarContato e ReenviarCodigo', () => {
	let bed: TestBed
	let informar: InformarContato
	let reenviar: ReenviarCodigo
	let desafios: DesafioRepository
	let email: MockEmailProvider

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		informar = bed.resolve(InformarContato)
		reenviar = bed.resolve(ReenviarCodigo)
		desafios = bed.resolve(DesafioRepository)
		email = bed.resolve(EmailProvider) as MockEmailProvider
	})

	beforeEach(async () => {
		await bed.reset()
		email.enviados.length = 0
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	async function desconhecido() {
		const d = DesafioDeIdentificacao.abrir({
			cpf: '11144477735',
			clienteId: null,
			destino: null,
			agora: new Date(),
			termosVersao: TERMOS_VIGENTES,
		})
		await desafios.save(d)
		return d.id.value
	}

	it('o e-mail informado vai normalizado para o desafio e recebe o código', async () => {
		const desafioId = await desconhecido()
		const r = await informar.execute({ desafioId, email: ' Maria@Gmail.com ' }, {})
		expect(r).toEqual({ situacao: 'CODIGO_ENVIADO', desafioId, destino: 'm***@gmail.com' })
		expect(email.enviados.map(e => e.para)).toEqual(['maria@gmail.com'])
	})

	it('o desafio de CPF conhecido recusa contato do chamador e não envia nada', async () => {
		await semearCliente()
		const d = DesafioDeIdentificacao.abrir({
			cpf: '52998224725',
			clienteId: CLIENTE_ID,
			destino: 'cadastro@gmail.com',
			agora: new Date(),
			termosVersao: TERMOS_VIGENTES,
		})
		await desafios.save(d)
		expect(await codigoDo(informar.execute({ desafioId: d.id.value, email: 'ladrao@x.com' }, {}))).toBe(
			'DESAFIO_INVALIDO',
		)
		expect(email.enviados).toHaveLength(0)
	})

	it('o reenvio manda outro código ao mesmo destino, até 3 envios na hora', async () => {
		const desafioId = await desconhecido()
		await informar.execute({ desafioId, email: 'maria@gmail.com' }, {})
		await reenviar.execute({ desafioId }, {})
		await reenviar.execute({ desafioId }, {})
		expect(await codigoDo(reenviar.execute({ desafioId }, {}))).toBe('IDENTIFICACAO_EM_EXCESSO')
		expect(email.enviados.map(e => e.para)).toEqual(['maria@gmail.com', 'maria@gmail.com', 'maria@gmail.com'])
		expect(email.enviados[1]?.html).not.toBe(email.enviados[0]?.html)
	})

	describe('reenvio de um desafio que já não vale não envia e-mail', () => {
		const agora = () => new Date()
		const aberto = (quando: Date) => {
			const d = DesafioDeIdentificacao.abrir({
				cpf: '11144477735',
				clienteId: null,
				destino: 'maria@gmail.com',
				agora: quando,
				termosVersao: TERMOS_VIGENTES,
			})
			d.enviarCodigo('123456', quando)
			return d
		}

		it('expirado', async () => {
			const d = aberto(new Date(Date.now() - 11 * 60_000))
			await desafios.save(d)
			expect(await codigoDo(reenviar.execute({ desafioId: d.id.value }, {}))).toBe('DESAFIO_EXPIRADO')
			expect(email.enviados).toHaveLength(0)
		})

		it('esgotado', async () => {
			const d = aberto(agora())
			for (let i = 0; i < 5; i++) tryCatch(() => d.verificar('000000', agora()))
			await desafios.save(d)
			expect(await codigoDo(reenviar.execute({ desafioId: d.id.value }, {}))).toBe('DESAFIO_EXPIRADO')
			expect(email.enviados).toHaveLength(0)
		})

		it('já verificado', async () => {
			const d = aberto(agora())
			d.verificar('123456', agora())
			await desafios.save(d)
			expect(await codigoDo(reenviar.execute({ desafioId: d.id.value }, {}))).toBe('DESAFIO_EXPIRADO')
			expect(email.enviados).toHaveLength(0)
		})
	})
})
