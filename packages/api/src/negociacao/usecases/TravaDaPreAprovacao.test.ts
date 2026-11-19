import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { MockUsuarioRepository } from '@equipe/repositories'
import { Empreendimento, Unidade } from '@estoque/entities'
import { MockEmpreendimentoRepository, MockUnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { MockJornadaRepository } from '@jornada/repositories'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockProvaDeVidaProvider } from '@shared/provaDeVida'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { truncar } from '@test/support'
import { IniciarNegociacao } from './IniciarNegociacao'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

/**
 * A negociação espera a pré-aprovação do cliente do app (task 29, frente 4, decisão 4): o cliente do app com a jornada
 * antes de `APROVADA` não negocia, com o mesmo `CREDITO_NAO_LIBERADO` e o motivo `PRE_APROVACAO` (plano P5). O
 * cliente cadastrado pelo Hub segue como hoje, e sem a identidade ligada ninguém muda (R2).
 */
describe('a trava da pré-aprovação na negociação', () => {
	let negociacoes: MockNegociacaoRepository
	let interesses: MockInteresseRepository
	let unidades: MockUnidadeRepository
	let empreendimentos: MockEmpreendimentoRepository
	let clientes: MockClienteRepository
	let jornadas: MockJornadaRepository
	let provaDeVida: MockProvaDeVidaProvider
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
		new IniciarNegociacao(
			negociacoes,
			interesses,
			unidades,
			jornadas,
			clientes,
			empreendimentos,
			provaDeVida,
			new MockUsuarioRepository(),
		)

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do `Handler`.
		await truncar(['evento_auditoria'])
		negociacoes = new MockNegociacaoRepository()
		interesses = new MockInteresseRepository()
		unidades = new MockUnidadeRepository()
		empreendimentos = new MockEmpreendimentoRepository()
		await empreendimentos.save(
			Empreendimento.restore({
				id: EMPREENDIMENTO,
				nome: 'Parque das Flores',
				endereco: {
					logradouro: 'Rua das Flores',
					numero: '10',
					bairro: 'Centro',
					cidade: 'João Pessoa',
					uf: 'PB',
					cep: '58000-000',
				},
				descricao: '',
				caracteristicas: [],
				galeria: [],
				publicado: true,
			}),
		)
		clientes = new MockClienteRepository()
		jornadas = new MockJornadaRepository()
		provaDeVida = new MockProvaDeVidaProvider()

		clienteId = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR }).id.value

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
	})

	/** O cliente da carteira, com a origem e a jornada no estado dados. */
	const clienteEm = async (origem: 'APP' | 'HUB', estado: EstadoJornada) => {
		await clientes.save(
			Cliente.restore({
				id: clienteId,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: CORRETOR,
				origem,
			}),
		)
		await jornadas.save(
			Jornada.restore({ id: crypto.randomUUID(), clienteId, estado, documentosEnviados: 0 }),
		)
	}

	it('cliente do app com a pré-aprovação pendente: CREDITO_NAO_LIBERADO com o motivo da pré-aprovação', async () => {
		for (const estado of [EstadoJornada.PODE_CONTINUAR, EstadoJornada.EM_ANALISE, EstadoJornada.RECUSADA]) {
			await clienteEm('APP', estado)
			const interesseId = await cenario()
			const { error } = await tryCatchAsync(() => usecase().execute({ interesseId }, corretor))
			expect({
				estado,
				codigo: (error as BaseError).code,
				publico: (error as BaseError).publicDetails,
			}).toEqual({
				estado,
				codigo: 'CREDITO_NAO_LIBERADO',
				publico: { motivo: 'PRE_APROVACAO' },
			})
		}
		expect(await negociacoes.findAtivaDoCliente(clienteId)).toBeNull()
	})

	it('aprovado (CONTA_LIBERADA ou CONTA_CRIADA) negocia', async () => {
		await clienteEm('APP', EstadoJornada.CONTA_CRIADA)
		const interesseId = await cenario()
		expect((await usecase().execute({ interesseId }, corretor)).id).toBeString()
	})

	it('cliente do Hub com jornada parada na identidade negocia como hoje', async () => {
		await clienteEm('HUB', EstadoJornada.PODE_CONTINUAR)
		const interesseId = await cenario()
		expect((await usecase().execute({ interesseId }, corretor)).id).toBeString()
	})

	it('sem a identidade ligada, ninguém do app é travado (R2)', async () => {
		provaDeVida.configurado = false
		await clienteEm('APP', EstadoJornada.PODE_CONTINUAR)
		const interesseId = await cenario()
		expect((await usecase().execute({ interesseId }, corretor)).id).toBeString()
	})

	it('a trava do bureau de antes segue sem o motivo da pré-aprovação', async () => {
		await clienteEm('HUB', EstadoJornada.BLOQUEADO_CORRETOR)
		const interesseId = await cenario()
		const { error } = await tryCatchAsync(() => usecase().execute({ interesseId }, corretor))
		expect((error as BaseError).code).toBe('CREDITO_NAO_LIBERADO')
		expect((error as BaseError).publicDetails).toBeUndefined()
	})
})
