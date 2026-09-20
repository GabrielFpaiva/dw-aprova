import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { Usuario } from '@equipe/entities'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { EscolherCorrespondente } from '@equipe/usecases'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, truncar } from '@test/support'
import { IniciarNegociacao } from './IniciarNegociacao'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const ADMIN = '3f6a1c85-2b9d-4e70-8a12-6d4f8b3c9e05'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

describe('IniciarNegociacao', () => {
	let negociacoes: MockNegociacaoRepository
	let interesses: MockInteresseRepository
	let unidades: MockUnidadeRepository
	let clientes: MockClienteRepository
	let usuarios: MockUsuarioRepository
	let processos: MockProcessosDoCorrespondente
	let clienteId: string
	let unidadeId: string

	/**
	 * Monta o cenário completo: cliente na carteira, unidade disponível, interesse pronto.
	 *
	 * Três `avancar()` diretos, e não um laço: o que o teste precisa afirmar é o estado de
	 * origem, não o caminho até ele.
	 */
	const cenario = async (estadoDoInteresse = EstadoInteresse.UNIDADE_ESCOLHIDA) => {
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR })
		if (estadoDoInteresse === EstadoInteresse.UNIDADE_ESCOLHIDA) {
			interesse.avancar()
			interesse.avancar()
			interesse.avancar()
		}
		await interesses.save(interesse)
		return interesse.id.value
	}

	const usecase = () =>
		new IniciarNegociacao(negociacoes, interesses, unidades, new EscolherCorrespondente(usuarios, processos))

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do `Handler`.
		await truncar(['evento_auditoria'])
		negociacoes = new MockNegociacaoRepository()
		interesses = new MockInteresseRepository()
		unidades = new MockUnidadeRepository()
		clientes = new MockClienteRepository()
		usuarios = new MockUsuarioRepository()
		processos = new MockProcessosDoCorrespondente()

		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR })
		await clientes.save(cliente)
		clienteId = cliente.id.value

		const unidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(unidade)
		unidadeId = unidade.id.value

		await usuarios.save(
			Usuario.restore({
				id: CORRESPONDENTE,
				nome: 'Correspondente',
				email: 'corresp@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
			}),
		)
	})

	it('bloqueia a unidade e nasce INICIADA', async () => {
		const interesseId = await cenario()

		const { id } = await usecase().execute({ interesseId }, corretor)

		expect((await negociacoes.findById(id))?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('converte o interesse de origem', async () => {
		const interesseId = await cenario()

		await usecase().execute({ interesseId }, corretor)

		expect((await interesses.findById(interesseId))?.estado).toBe(EstadoInteresse.CONVERTIDO)
	})

	it('atribui o correspondente disponível', async () => {
		const interesseId = await cenario()

		const { correspondenteId } = await usecase().execute({ interesseId }, corretor)

		expect(correspondenteId).toBe(CORRESPONDENTE)
	})

	it('deixa o evento de auditoria com a unidade e o correspondente atribuído', async () => {
		const interesseId = await cenario()

		const { id } = await usecase().execute({ interesseId }, corretor)

		const [evento] = await eventosDe('iniciar_negociacao')
		expect(evento).toMatchObject({
			entidade: 'negociacao',
			entidadeId: id,
			dados: { unidadeId, correspondenteId: CORRESPONDENTE },
		})
		// O sorteio do correspondente é leitura: não deixa evento próprio.
		expect(await eventosDe('escolher_correspondente')).toHaveLength(0)
	})

	/** A venda não para porque a equipe interna está incompleta: vai para a fila do admin. */
	it('sem correspondente disponível, a negociação nasce sem dono', async () => {
		const semNinguem = new MockUsuarioRepository()
		const interesseId = await cenario()

		const { id, correspondenteId } = await new IniciarNegociacao(
			negociacoes,
			interesses,
			unidades,
			new EscolherCorrespondente(semNinguem, processos),
		).execute({ interesseId }, corretor)

		expect(correspondenteId).toBeNull()
		expect((await negociacoes.findById(id))?.correspondenteId).toBeNull()
	})

	it('recusa interesse que ainda não chegou em UNIDADE_ESCOLHIDA', async () => {
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR })
		await interesses.save(interesse)

		const { error } = await tryCatchAsync(() =>
			usecase().execute({ interesseId: interesse.id.value }, corretor),
		)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ESTA_PRONTO')
	})

	it('recusa unidade que já saiu do estoque', async () => {
		const interesseId = await cenario()
		const unidade = await unidades.findById(unidadeId)
		if (!unidade) throw new Error('unidade não semeada')
		unidade.entrarEmNegociacao()
		await unidades.save(unidade)

		const { error } = await tryCatchAsync(() => usecase().execute({ interesseId }, corretor))

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
	})

	it('encerra os outros interesses do cliente e os de outros clientes na unidade', async () => {
		const interesseId = await cenario()

		const outraUnidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero: '102',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(outraUnidade)
		const doMesmoCliente = Interesse.criar({
			clienteId,
			unidadeId: outraUnidade.id.value,
			corretorId: CORRETOR,
		})
		await interesses.save(doMesmoCliente)

		const outroCliente = Cliente.create({ cpf: '15350946056', corretorId: CORRETOR })
		await clientes.save(outroCliente)
		const deOutroCliente = Interesse.criar({
			clienteId: outroCliente.id.value,
			unidadeId,
			corretorId: CORRETOR,
		})
		await interesses.save(deOutroCliente)

		await usecase().execute({ interesseId }, corretor)

		expect((await interesses.findById(doMesmoCliente.id.value))?.estado).toBe(EstadoInteresse.NAO_SELECIONADO)
		expect((await interesses.findById(deOutroCliente.id.value))?.estado).toBe(EstadoInteresse.NAO_SELECIONADO)
	})

	/**
	 * O admin tem escopo TODOS e não passa pela checagem de carteira do `carregarNoAlcance` —
	 * a negociação tem que nascer com o dono do interesse, não com quem apertou o botão, senão
	 * o corretor que atendeu o cliente some da própria lista de negociações.
	 */
	it('o admin inicia negociação da fila de outro corretor e o dono continua sendo o corretor', async () => {
		const interesseId = await cenario()

		const { id } = await usecase().execute({ interesseId }, admin)

		expect((await negociacoes.findById(id))?.corretorId.value).toBe(CORRETOR)
	})

	it('o corretor não inicia negociação a partir da fila de outro', async () => {
		const interesseId = await cenario()

		const { error } = await tryCatchAsync(() =>
			usecase().execute(
				{ interesseId },
				{ usuario: { id: CORRESPONDENTE, email: 'outro@dw.com', papel: Papel.CORRETOR } },
			),
		)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ENCONTRADO')
	})
})
