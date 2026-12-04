import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Empreendimento } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockEmpreendimentoRepository, MockUnidadeRepository } from '@estoque/repositories'
import { eventosEmMemoria, limparEventosEmMemoria } from '@shared/auditoria'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage/MockDocumentoStorage'
import { MockFotoStorage } from '@shared/storage/MockFotoStorage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import {
	BloquearUnidade,
	CriarEmpreendimento,
	CriarEmpreendimentoInputSchema,
	CriarUnidade,
	CriarUnidadeInputSchema,
	EditarEmpreendimento,
	EditarEmpreendimentoInputSchema,
	EditarUnidade,
	EditarUnidadeInputSchema,
	LiberarUnidade,
	ListarEmpreendimentos,
	ListarUnidades,
	ObterEmpreendimento,
	OcultarEmpreendimento,
	PublicarEmpreendimento,
	VitrineDeEmpreendimentos,
} from './index'

const admin = {
	usuario: { id: '11111111-1111-4111-8111-111111111111', email: 'admin@dw.com', papel: Papel.GERENTE },
}
const cliente = {
	usuario: { id: '22222222-2222-4222-8222-222222222222', email: 'cliente@dw.com', papel: Papel.CLIENTE },
}
const dadosEmpreendimento = {
	nome: 'Parque das Flores',
	endereco: {
		logradouro: 'Rua das Flores',
		numero: '10',
		bairro: 'Centro',
		cidade: 'João Pessoa',
		uf: 'PB',
		cep: '58000-000',
	},
	descricao: 'Apartamentos',
	caracteristicas: [],
	galeria: [],
}

// A lista em memória é do processo inteiro: cada teste começa com ela vazia.
beforeEach(() => limparEventosEmMemoria())

describe('estoque · usecases', () => {
	it('CORRETOR não cria empreendimento', async () => {
		const { error } = await tryCatchAsync(() =>
			new CriarEmpreendimento(new MockEmpreendimentoRepository()).execute(dadosEmpreendimento, {
				usuario: { ...admin.usuario, papel: Papel.CORRETOR },
			}),
		)
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('CLIENTE só vê unidades disponíveis de empreendimento publicado', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const criado = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		const e = await empreendimentos.findById(criado.id)
		if (!e) throw new Error('empreendimento não criado')
		e.publicar()
		await empreendimentos.save(e)
		await new CriarUnidade(empreendimentos, unidades).execute(
			{
				empreendimentoId: e.id.value,
				bloco: 'A',
				numero: '101',
				andar: 1,
				planta: '2Q',
				quartos: 2,
				metragem: 48,
				valor: '210000.00',
			},
			admin,
		)
		const unidadeCriada = (await unidades.list({ empreendimentoId: e.id.value }))[0]
		if (!unidadeCriada) throw new Error('unidade não criada')
		unidadeCriada.entrarEmNegociacao()
		await unidades.save(unidadeCriada)
		await new CriarUnidade(empreendimentos, unidades).execute(
			{
				empreendimentoId: e.id.value,
				bloco: 'A',
				numero: '102',
				andar: 1,
				planta: '2Q',
				quartos: 2,
				metragem: 48,
				valor: '210000.00',
			},
			admin,
		)
		const lida = await new ListarUnidades(empreendimentos, unidades).execute(
			{ empreendimentoId: e.id.value },
			cliente,
		)
		expect(lida.unidades).toHaveLength(1)
		expect(lida.unidades[0]?.numero).toBe('102')
	})

	/** Review da #188: o contrato congela o valor da unidade como VGV, e a venda de R$ 0 não existe. */
	it('cadastro e edição recusam unidade de valor 0; um centavo passa', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const { id } = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		const unidade = {
			empreendimentoId: id,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '210000.00',
		}
		const criar = new CriarUnidade(empreendimentos, unidades)
		for (const valor of ['0', '0.00', '00.0'])
			expect(await erroDe(criar.execute({ ...unidade, valor }, admin))).toBeInstanceOf(ZodError)
		const { unidade: criada } = await criar.execute({ ...unidade, valor: '0.01' }, admin)
		const editar = new EditarUnidade(unidades, empreendimentos)
		expect(await erroDe(editar.execute({ id: criada.id, ...unidade, valor: '0' }, admin))).toBeInstanceOf(
			ZodError,
		)
		expect((await unidades.findById(criada.id))?.valor).toBe('0.01')
	})

	it('editar, publicar, ocultar e editar unidade deixam evento, cada um com a própria ação', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const { id } = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		await new EditarEmpreendimento(empreendimentos).execute(
			{ id, ...dadosEmpreendimento, nome: 'Parque Novo' },
			admin,
		)
		await new PublicarEmpreendimento(empreendimentos).execute({ id, publicado: true }, admin)
		await new OcultarEmpreendimento(empreendimentos).execute({ id, publicado: false }, admin)
		const unidade = {
			empreendimentoId: id,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '210000.00',
		}
		const { unidade: criada } = await new CriarUnidade(empreendimentos, unidades).execute(unidade, admin)
		await new EditarUnidade(unidades, empreendimentos).execute(
			{ id: criada.id, ...unidade, numero: '102' },
			admin,
		)

		const acao = (nome: string) => eventosEmMemoria.find(e => e.acao === nome)
		expect(acao('editar_empreendimento')).toMatchObject({ entidadeId: id, dados: { nome: 'Parque Novo' } })
		// Publicar e ocultar são a mesma classe; o evento sai com o nome de cada rota.
		expect(acao('publicar_empreendimento')?.dados).toEqual({ publicado: true })
		expect(acao('ocultar_empreendimento')?.dados).toEqual({ publicado: false })
		expect(acao('editar_unidade')).toMatchObject({
			entidadeId: criada.id,
			clienteId: null,
			dados: { numero: '102' },
		})
	})

	/**
	 * Anexo B, item 41: mudar o valor de uma unidade vendida ou reservada não deixava rastro do valor
	 * anterior — a auditoria só guardava bloco e número. Agora o evento leva o estado da unidade e o
	 * antes/depois de cada campo que mudou, e só dos que mudaram.
	 */
	it('editar unidade vendida audita o estado e o antes e depois do que mudou', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const { id } = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		const unidade = {
			empreendimentoId: id,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '210000.00',
		}
		const { unidade: criada } = await new CriarUnidade(empreendimentos, unidades).execute(unidade, admin)
		const u = await unidades.findById(criada.id)
		if (!u) throw new Error('unidade não criada')
		u.entrarEmNegociacao()
		u.reservar()
		u.vender()
		await unidades.save(u)

		await new EditarUnidade(unidades, empreendimentos).execute(
			{ id: criada.id, ...unidade, valor: '250000', metragem: 48.5 },
			admin,
		)

		const evento = eventosEmMemoria.find(e => e.acao === 'editar_unidade')
		expect(evento?.dados).toEqual({
			empreendimentoId: id,
			bloco: 'A',
			numero: '101',
			estado: EstadoUnidade.VENDIDA,
			alteracoes: {
				valor: { de: '210000.00', para: '250000.00' },
				metragem: { de: 48, para: 48.5 },
			},
		})
	})

	it('rejeita unidade duplicada', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const criado = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		const input = {
			empreendimentoId: criado.id,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '210000.00',
		}
		await new CriarUnidade(empreendimentos, unidades).execute(input, admin)
		const { error } = await tryCatchAsync(() =>
			new CriarUnidade(empreendimentos, unidades).execute(input, admin),
		)
		expect((error as BaseError).code).toBe('UNIDADE_DUPLICADA')
	})
})

describe('regressões da revisão de estoque', () => {
	it('aceita endereço vazio ou parcial na criação e edição, mas recusa formatos inválidos', () => {
		const vazio = { logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '' }
		for (const schema of [CriarEmpreendimentoInputSchema, EditarEmpreendimentoInputSchema]) {
			for (const endereco of [vazio, { ...vazio, bairro: 'Novo Geisel' }]) {
				expect(schema.safeParse({ ...dadosEmpreendimento, id: admin.usuario.id, endereco }).success).toBe(
					true,
				)
			}
			for (const endereco of [
				{ ...vazio, cep: '123' },
				{ ...vazio, uf: '12' },
			]) {
				expect(schema.safeParse({ ...dadosEmpreendimento, id: admin.usuario.id, endereco }).success).toBe(
					false,
				)
			}
		}
	})
	it('limita nomes em criação e edição', () => {
		for (const schema of [CriarEmpreendimentoInputSchema, EditarEmpreendimentoInputSchema]) {
			expect(
				schema.safeParse({ ...dadosEmpreendimento, id: admin.usuario.id, nome: 'a'.repeat(160) }).success,
			).toBe(true)
			expect(
				schema.safeParse({ ...dadosEmpreendimento, id: admin.usuario.id, nome: 'a'.repeat(161) }).success,
			).toBe(false)
		}
	})
	it('recusa documentos privados e caminhos relativos na galeria', () => {
		for (const path of [
			'negociacao/123/rg.pdf',
			'galeria/../rg.png',
			'galeria/rg.pdf',
			'galeria/sub/rg.png',
			'fotos/../rg.png',
			'fotos/rg.pdf',
			'fotos/sub/rg.png',
		]) {
			expect(
				CriarEmpreendimentoInputSchema.safeParse({ ...dadosEmpreendimento, galeria: [path] }).success,
			).toBe(false)
		}
	})
	/**
	 * Anexo B, item 42: o filtro de publicação olhava o papel CLIENTE, que ninguém tem — o app chega
	 * com o token de cliente (`clienteId`), sem `usuario`, e era recusado. "Publicar/Ocultar no app"
	 * não mudava nada. Agora o app lê com o token dele, e só o que está publicado.
	 */
	describe('publicação: o app só vê o que está publicado', () => {
		const doApp = { clienteId: '33333333-3333-4333-8333-333333333333' }

		async function montar() {
			const empreendimentos = new MockEmpreendimentoRepository()
			const unidades = new MockUnidadeRepository()
			const storage = new MockDocumentoStorage()
			const fotos = new MockFotoStorage()
			const publicado = Empreendimento.criar({ ...dadosEmpreendimento, nome: 'Publicado' })
			publicado.publicar()
			await empreendimentos.save(publicado)
			const oculto = Empreendimento.criar({ ...dadosEmpreendimento, nome: 'Oculto' })
			await empreendimentos.save(oculto)
			const unidade = (empreendimentoId: string, numero: string) =>
				new CriarUnidade(empreendimentos, unidades).execute(
					{
						empreendimentoId,
						bloco: 'A',
						numero,
						andar: 1,
						planta: '2Q',
						quartos: 2,
						metragem: 48,
						valor: '210000.00',
					},
					admin,
				)
			await unidade(publicado.id.value, '101')
			const { unidade: emNegociacao } = await unidade(publicado.id.value, '102')
			const u = await unidades.findById(emNegociacao.id)
			u?.entrarEmNegociacao()
			if (u) await unidades.save(u)
			await unidade(oculto.id.value, '201')
			return {
				listar: (ctx: object) => new ListarEmpreendimentos(storage, fotos, empreendimentos).execute({}, ctx),
				obter: (id: string, ctx: object) =>
					new ObterEmpreendimento(storage, fotos, empreendimentos).execute({ id }, ctx),
				unidadesDe: (empreendimentoId: string, ctx: object) =>
					new ListarUnidades(empreendimentos, unidades).execute({ empreendimentoId }, ctx),
				publicado,
				oculto,
			}
		}

		{
			const ctx = doApp
			it('o app, com o token de cliente: lista só o publicado, e o oculto é 404 no detalhe e nas unidades', async () => {
				const m = await montar()
				expect((await m.listar(ctx)).empreendimentos.map(e => e.nome)).toEqual(['Publicado'])
				expect((await erroDe(m.obter(m.oculto.id.value, ctx))).code).toBe('EMPREENDIMENTO_NAO_ENCONTRADO')
				expect((await erroDe(m.unidadesDe(m.oculto.id.value, ctx))).code).toBe(
					'EMPREENDIMENTO_NAO_ENCONTRADO',
				)
				// do publicado, só a unidade disponível
				expect((await m.unidadesDe(m.publicado.id.value, ctx)).unidades.map(u => u.numero)).toEqual(['101'])
			})
		}

		it('sem conta e sem o token do app, continua recusado', async () => {
			const m = await montar()
			expect((await erroDe(m.listar({}))).code).toBe('NAO_AUTENTICADO')
			expect((await erroDe(m.obter(m.publicado.id.value, {}))).code).toBe('NAO_AUTENTICADO')
			expect((await erroDe(m.unidadesDe(m.publicado.id.value, {}))).code).toBe('NAO_AUTENTICADO')
		})

		it('a equipe do Hub continua vendo tudo', async () => {
			const m = await montar()
			expect((await m.listar(admin)).empreendimentos.map(e => e.nome).sort()).toEqual(['Oculto', 'Publicado'])
			expect((await m.obter(m.oculto.id.value, admin)).empreendimento.nome).toBe('Oculto')
			expect((await m.unidadesDe(m.publicado.id.value, admin)).unidades).toHaveLength(2)
		})

		/**
		 * Review da #184: o FINANCEIRO opera só o módulo financeiro (task 68). A leitura é `publico`,
		 * então ele entra, mas vê o estoque como o app: o oculto e a unidade indisponível não são dele.
		 */
		it('o FINANCEIRO vê o estoque como o app, sem o oculto nem a unidade indisponível', async () => {
			const m = await montar()
			const financeiro = {
				usuario: { id: '44444444-4444-4444-8444-444444444444', email: 'fin@dw.com', papel: Papel.FINANCEIRO },
			}
			expect((await m.listar(financeiro)).empreendimentos.map(e => e.nome)).toEqual(['Publicado'])
			expect((await erroDe(m.obter(m.oculto.id.value, financeiro))).code).toBe(
				'EMPREENDIMENTO_NAO_ENCONTRADO',
			)
			expect((await m.unidadesDe(m.publicado.id.value, financeiro)).unidades.map(u => u.numero)).toEqual([
				'101',
			])
		})
	})

	it('omite imagens ausentes e nunca assina documentos de registros antigos', async () => {
		const repo = new MockEmpreendimentoRepository()
		const storage = new MockDocumentoStorage()
		const fotos = new MockFotoStorage()
		const e = Empreendimento.criar({
			...dadosEmpreendimento,
			galeria: ['galeria/ausente.jpg', 'negociacao/123/rg.pdf', 'galeria/ok.png'],
		})
		e.publicar()
		await repo.save(e)
		storage.enviados.set('galeria/ok.png', { bytes: new Uint8Array(), contentType: 'image/png' })
		storage.enviados.set('negociacao/123/rg.pdf', { bytes: new Uint8Array(), contentType: 'application/pdf' })
		const lista = await new ListarEmpreendimentos(storage, fotos, repo).execute({}, cliente)
		const detalhe = await new ObterEmpreendimento(storage, fotos, repo).execute({ id: e.id.value }, cliente)
		expect(lista.empreendimentos).toHaveLength(1)
		expect(detalhe.empreendimento).toEqual(lista.empreendimentos[0]!)
		expect(detalhe.empreendimento.galeria).toHaveLength(1)
		expect(detalhe.empreendimento.galeria[0]).toContain('/galeria/ok.png')
		expect(detalhe.empreendimento.galeriaChaves).toEqual(['galeria/ausente.jpg', 'galeria/ok.png'])
	})
	it('foto nova sai pela URL pública, sem assinar; a antiga, assinada; a ordem é a da galeria', async () => {
		const repo = new MockEmpreendimentoRepository()
		const storage = new MockDocumentoStorage()
		const fotos = new MockFotoStorage()
		const e = Empreendimento.criar({
			...dadosEmpreendimento,
			galeria: ['fotos/capa.png', 'galeria/antiga.png', 'fotos/sala.jpg'],
		})
		e.publicar()
		await repo.save(e)
		storage.enviados.set('galeria/antiga.png', { bytes: new Uint8Array(), contentType: 'image/png' })
		const { empreendimento } = await new ObterEmpreendimento(storage, fotos, repo).execute(
			{ id: e.id.value },
			cliente,
		)
		expect(empreendimento.galeria).toEqual([
			fotos.urlPublica('fotos/capa.png'),
			expect.stringContaining('/galeria/antiga.png?token='),
			fotos.urlPublica('fotos/sala.jpg'),
		])
		expect(empreendimento.galeriaChaves).toEqual(['fotos/capa.png', 'galeria/antiga.png', 'fotos/sala.jpg'])
	})

	it('criar e editar aceitam a chave do bucket público junto com a antiga', () => {
		const galeria = ['galeria/antiga.png', 'fotos/0b7c.png']
		expect(CriarEmpreendimentoInputSchema.safeParse({ ...dadosEmpreendimento, galeria }).success).toBe(true)
		expect(
			EditarEmpreendimentoInputSchema.safeParse({
				...dadosEmpreendimento,
				id: '44444444-4444-4444-8444-444444444444',
				galeria,
			}).success,
		).toBe(true)
	})

	/** Spec da Duda (D-17): a gerente preenche, o atendimento do Instagram informa. */
	describe('o que o atendimento informa', () => {
		const informados = {
			parcelaAPartirDe: '850.00',
			quartos: '2 ou 3 quartos',
			metragem: '45 a 52 m²',
			entrega: 'Pronto para morar',
		}
		const vazios = { parcelaAPartirDe: null, quartos: null, metragem: null, entrega: null }
		async function montar() {
			const repo = new MockEmpreendimentoRepository()
			const { id } = await new CriarEmpreendimento(repo).execute(
				{ ...dadosEmpreendimento, ...informados },
				admin,
			)
			const obter = new ObterEmpreendimento(new MockDocumentoStorage(), new MockFotoStorage(), repo)
			const ler = async () => (await obter.execute({ id }, admin)).empreendimento
			return { repo, id, ler, editar: new EditarEmpreendimento(repo) }
		}

		it('cria e lê os quatro campos', async () => {
			const { ler } = await montar()
			expect(await ler()).toMatchObject(informados)
		})

		it('a edição sem os campos (o site de antes) mantém o que estava; null apaga', async () => {
			const { id, ler, editar } = await montar()
			const { empreendimento } = await editar.execute({ id, ...dadosEmpreendimento }, admin)
			expect(empreendimento).toMatchObject(informados)
			expect(await ler()).toMatchObject(informados)
			await editar.execute({ id, ...dadosEmpreendimento, ...vazios }, admin)
			expect(await ler()).toMatchObject(vazios)
		})

		it('publicar e ocultar mantêm os quatro campos', async () => {
			const { repo, id, ler } = await montar()
			await repo.updatePublicacao(id, true)
			expect(await ler()).toMatchObject(informados)
			await repo.updatePublicacao(id, false)
			expect(await ler()).toMatchObject(informados)
		})

		it('recusa parcela zero, parcela que não cabe na coluna e texto acima do limite', () => {
			const aceita = (extra: object) =>
				CriarEmpreendimentoInputSchema.safeParse({ ...dadosEmpreendimento, ...extra }).success
			expect(
				aceita({ parcelaAPartirDe: '99999999.99', quartos: 'a'.repeat(40), entrega: 'a'.repeat(60) }),
			).toBe(true)
			for (const errado of [
				{ parcelaAPartirDe: '0' },
				{ parcelaAPartirDe: '100000000' },
				{ parcelaAPartirDe: '850,00' },
				{ quartos: 'a'.repeat(41) },
				{ metragem: 'a'.repeat(41) },
				{ entrega: 'a'.repeat(61) },
			])
				expect(aceita(errado)).toBe(false)
		})

		it('a vitrine da landing não ganha os campos', async () => {
			const { repo, id } = await montar()
			await repo.updatePublicacao(id, true)
			const { empreendimentos } = await new VitrineDeEmpreendimentos(
				new MockFotoStorage(),
				repo,
				new MockUnidadeRepository(),
			).execute({}, {})
			expect(empreendimentos).toHaveLength(1)
			// '850.00', e não '850': o id é aleatório e pode conter '850'.
			expect(JSON.stringify(empreendimentos)).not.toContain('850.00')
			expect(empreendimentos[0]).toMatchObject({ quartos: null, metragem: null })
		})
	})

	/**
	 * A vitrine é a leitura da landing (task 74): anônima, porque a landing não tem token nenhum. Por
	 * isso só o publicado, para qualquer um que chame — até a equipe, que no catálogo vê tudo —, e só a
	 * foto do bucket público: a vitrine não assina nada do bucket privado nem vai ao storage.
	 */
	describe('vitrine da landing', () => {
		async function montar() {
			const empreendimentos = new MockEmpreendimentoRepository()
			const unidades = new MockUnidadeRepository()
			const fotos = new MockFotoStorage()
			const publicado = Empreendimento.criar({
				...dadosEmpreendimento,
				nome: 'Publicado',
				galeria: ['galeria/antiga.png', 'fotos/capa.png', 'fotos/sala.jpg'],
			})
			publicado.publicar()
			await empreendimentos.save(publicado)
			const oculto = Empreendimento.criar({
				...dadosEmpreendimento,
				nome: 'Oculto',
				galeria: ['fotos/o.png'],
			})
			await empreendimentos.save(oculto)
			const unidade = async (empreendimentoId: string, numero: string, quartos: number, metragem: number) => {
				const { unidade: u } = await new CriarUnidade(empreendimentos, unidades).execute(
					{
						empreendimentoId,
						bloco: 'A',
						numero,
						andar: 1,
						planta: '2Q',
						quartos,
						metragem,
						valor: '210000.00',
					},
					admin,
				)
				return u.id
			}
			await unidade(publicado.id.value, '101', 2, 42.5)
			await unidade(publicado.id.value, '102', 3, 58)
			const vendida = await unidade(publicado.id.value, '103', 4, 90)
			const u = await unidades.findById(vendida)
			u?.entrarEmNegociacao()
			if (u) await unidades.save(u)
			await unidade(oculto.id.value, '201', 2, 40)
			const vitrine = (ctx: object) =>
				new VitrineDeEmpreendimentos(fotos, empreendimentos, unidades).execute({}, ctx)
			return { vitrine, fotos, publicado }
		}

		it('anônima: só o publicado, só as fotos públicas, e o resumo das unidades disponíveis', async () => {
			const { vitrine, fotos, publicado } = await montar()
			const { empreendimentos } = await vitrine({})
			expect(empreendimentos).toEqual([
				{
					id: publicado.id.value,
					nome: 'Publicado',
					bairro: 'Centro',
					cidade: 'João Pessoa',
					uf: 'PB',
					fotos: [fotos.urlPublica('fotos/capa.png'), fotos.urlPublica('fotos/sala.jpg')],
					quartos: { de: 2, ate: 3 },
					metragem: { de: 42.5, ate: 58 },
				},
			])
			// nunca o valor da unidade: a landing mostra parcela, nunca preço total
			expect(JSON.stringify(empreendimentos)).not.toContain('210000')
		})

		it('a equipe do Hub e o app também só veem o publicado aqui', async () => {
			const { vitrine } = await montar()
			for (const ctx of [admin, cliente, { clienteId: '33333333-3333-4333-8333-333333333333' }])
				expect((await vitrine(ctx)).empreendimentos.map(e => e.nome)).toEqual(['Publicado'])
		})

		/** Review da #178: rota anônima sem limite; uma leitura de unidades por empreendimento tomava o pool. */
		it('lê as unidades uma vez só, qualquer que seja o número de empreendimentos', async () => {
			const empreendimentos = new MockEmpreendimentoRepository()
			for (const nome of ['Um', 'Dois', 'Três', 'Quatro']) {
				const e = Empreendimento.criar({ ...dadosEmpreendimento, nome })
				e.publicar()
				await empreendimentos.save(e)
			}
			const unidades = new MockUnidadeRepository()
			const leituras: string[] = []
			const list = unidades.list.bind(unidades)
			const faixas = unidades.faixasDasDisponiveis.bind(unidades)
			unidades.list = async (...args) => {
				leituras.push('list')
				return list(...args)
			}
			unidades.faixasDasDisponiveis = async (...args) => {
				leituras.push(`faixas:${args[0].length}`)
				return faixas(...args)
			}
			const { empreendimentos: lista } = await new VitrineDeEmpreendimentos(
				new MockFotoStorage(),
				empreendimentos,
				unidades,
			).execute({}, {})
			expect(lista).toHaveLength(4)
			expect(leituras).toEqual(['faixas:4'])
		})

		it('sem unidade disponível, o resumo é nulo e o empreendimento continua na vitrine', async () => {
			const empreendimentos = new MockEmpreendimentoRepository()
			const e = Empreendimento.criar({ ...dadosEmpreendimento, galeria: [] })
			e.publicar()
			await empreendimentos.save(e)
			const { empreendimentos: lista } = await new VitrineDeEmpreendimentos(
				new MockFotoStorage(),
				empreendimentos,
				new MockUnidadeRepository(),
			).execute({}, {})
			expect(lista).toHaveLength(1)
			expect(lista[0]).toMatchObject({ fotos: [], quartos: null, metragem: null })
		})
	})

	it('restaura estado e histórico se a gravação falhar, sem PostgreSQL', async () => {
		const empreendimentos = new MockEmpreendimentoRepository()
		const unidades = new MockUnidadeRepository()
		const e = await new CriarEmpreendimento(empreendimentos).execute(dadosEmpreendimento, admin)
		await new CriarUnidade(empreendimentos, unidades).execute(
			{
				empreendimentoId: e.id,
				bloco: 'A',
				numero: '1',
				andar: 1,
				planta: '2Q',
				quartos: 2,
				metragem: 48,
				valor: '100.00',
			},
			admin,
		)
		const u = (await unidades.list({ empreendimentoId: e.id }))[0]!
		const salvar = unidades.saveHistorico.bind(unidades)
		unidades.saveHistorico = async h => {
			await salvar(h)
			throw new Error('falha audit')
		}
		expect(
			(await erroDe(new BloquearUnidade(unidades).execute({ id: u.id.value, motivo: 'manutenção' }, admin)))
				.message,
		).toContain('falha audit')
		expect((await unidades.findById(u.id.value))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect(await unidades.listHistorico(u.id.value)).toHaveLength(0)
		unidades.saveHistorico = salvar
		await new BloquearUnidade(unidades).execute({ id: u.id.value, motivo: 'manutenção' }, admin)
		unidades.saveHistorico = async h => {
			await salvar(h)
			throw new Error('falha audit')
		}
		expect((await erroDe(new LiberarUnidade(unidades).execute({ id: u.id.value }, admin))).message).toContain(
			'falha audit',
		)
		expect((await unidades.findById(u.id.value))?.estado).toBe(EstadoUnidade.BLOQUEADA)
		expect(await unidades.listHistorico(u.id.value)).toHaveLength(1)
		unidades.saveHistorico = salvar
		await new LiberarUnidade(unidades).execute({ id: u.id.value }, admin)
		expect((await unidades.findById(u.id.value))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect(await unidades.listHistorico(u.id.value)).toHaveLength(2)
		// As duas tentativas que falharam no histórico não chegaram a auditar; só as que passaram.
		expect(eventosEmMemoria.map(e => e.acao)).toEqual([
			'criar_empreendimento',
			'criar_unidade',
			'bloquear_unidade',
			'liberar_unidade',
		])
		expect(eventosEmMemoria.find(e => e.acao === 'bloquear_unidade')).toMatchObject({
			entidadeId: u.id.value,
			autorTipo: 'USUARIO',
			autorId: admin.usuario.id,
			clienteId: null,
			dados: { de: EstadoUnidade.DISPONIVEL, para: EstadoUnidade.BLOQUEADA, motivo: 'manutenção' },
		})
	})
})

it('valida limites int4 na criação e edição de unidades', () => {
	const input = {
		id: admin.usuario.id,
		empreendimentoId: admin.usuario.id,
		bloco: 'A',
		numero: '101',
		andar: 1,
		planta: '2Q',
		quartos: 2,
		metragem: 48,
		valor: '210000.00',
	}
	for (const schema of [CriarUnidadeInputSchema, EditarUnidadeInputSchema]) {
		for (const andar of [-2147483648, -1, 0, 2147483647]) {
			expect(schema.safeParse({ ...input, andar }).success).toBe(true)
		}
		for (const andar of [-2147483649, 2147483648, 1.5]) {
			expect(schema.safeParse({ ...input, andar }).success).toBe(false)
		}
		for (const quartos of [0, 2147483647]) {
			expect(schema.safeParse({ ...input, quartos }).success).toBe(true)
		}
		for (const quartos of [-1, 2147483648, 1.5]) {
			expect(schema.safeParse({ ...input, quartos }).success).toBe(false)
		}
	}
})
