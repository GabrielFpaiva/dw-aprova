import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { MockUsuarioRepository } from '@equipe/repositories'
import { Empreendimento, Unidade } from '@estoque/entities'
import { EstadoUnidade, PreferenciaAndar } from '@estoque/enums'
import { MockEmpreendimentoRepository, MockUnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { Jornada } from '@jornada/entities'
import { MockJornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { MockLeadRepository } from '@lead/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockProvaDeVidaProvider } from '@shared/provaDeVida'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import { IniciarNegociacao } from './IniciarNegociacao'

/**
 * Sem a identidade ligada (R2 da task 29, frente 4): estes testes são da trava do bureau, e o cliente do `Cliente.create` é do
 * app. A trava da pré-aprovação, com a identidade ligada, está em `TravaDaPreAprovacao.test.ts`.
 */
const identidadeDesligada = () => Object.assign(new MockProvaDeVidaProvider(), { configurado: false })

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('IniciarNegociacao', () => {
	let negociacoes: MockNegociacaoRepository
	let interesses: MockInteresseRepository
	let unidades: MockUnidadeRepository
	let empreendimentos: MockEmpreendimentoRepository
	let clientes: MockClienteRepository
	let jornadas: MockJornadaRepository
	let leads: MockLeadRepository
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
			identidadeDesligada(),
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
		leads = new MockLeadRepository(clientes)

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

	/**
	 * Fase 1D: o correspondente entra quando o corretor sinaliza a documentação anexada
	 * (`conducao/usecases/SinalizarDocumentacaoAnexada`), não quando a negociação abre.
	 */
	it('nasce sem correspondente', async () => {
		const interesseId = await cenario()

		const saida = await usecase().execute({ interesseId }, corretor)

		expect(saida).toEqual({ id: saida.id })
		expect((await negociacoes.findById(saida.id))?.correspondenteId).toBeNull()
	})

	it('deixa o evento de auditoria com a unidade, e não sorteia correspondente', async () => {
		const interesseId = await cenario()

		const { id } = await usecase().execute({ interesseId }, corretor)

		const [evento] = await eventosDe('iniciar_negociacao')
		expect(evento).toMatchObject({ entidade: 'negociacao', entidadeId: id })
		expect(evento?.dados).toEqual({ unidadeId, empreendimentoId: null, preferenciaAndar: null })
		expect(await eventosDe('escolher_correspondente')).toHaveLength(0)
	})

	it('recusa interesse que ainda não chegou em UNIDADE_ESCOLHIDA', async () => {
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR })
		await interesses.save(interesse)

		const { error } = await tryCatchAsync(() =>
			usecase().execute({ interesseId: interesse.id.value }, corretor),
		)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ESTA_PRONTO')
	})

	/**
	 * O interesse nasceu com o empreendimento publicado, e o Gerente o ocultou depois: fora de venda,
	 * a unidade não é bloqueada para ninguém (decisões da supertask de 29/09, item 3).
	 */
	it('recusa unidade de empreendimento que o Gerente tirou de venda, e a unidade fica disponível', async () => {
		const interesseId = await cenario()
		unidades.ocultarEmpreendimento(EMPREENDIMENTO)

		const { error } = await tryCatchAsync(() => usecase().execute({ interesseId }, corretor))

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect((await interesses.findById(interesseId))?.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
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

	/** #343 (gerente opera como corretor): o Gerente inicia a negociação do interesse de outra carteira; o correspondente segue de fora. */
	it('o Gerente inicia a negociação do interesse de outra carteira, e o correspondente é recusado', async () => {
		const interesseId = await cenario()

		const { id } = await usecase().execute({ interesseId }, gerente)
		expect(await negociacoes.findById(id)).toBeTruthy()

		const doCorrespondente = await tryCatchAsync(() =>
			usecase().execute(
				{ interesseId },
				{ usuario: { id: CORRESPONDENTE, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
			),
		)
		expect((doCorrespondente.error as BaseError).code).toBe('NAO_AUTORIZADO')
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

	/**
	 * Anexo B, item 19: a B07 chama este usecase direto, e só o `AbrirNegociacaoDireta` conferia o
	 * crédito. Cliente bloqueado no bureau abria negociação pela fila de interesses.
	 */
	it('jornada bloqueada pelo bureau (antes da task 58) é recusada, e a unidade fica no estoque', async () => {
		const interesseId = await cenario()
		const jornada = Jornada.create({ clienteId })
		jornada.serasaBloqueou()
		await jornadas.save(jornada)

		const bloqueado = await tryCatchAsync(() => usecase().execute({ interesseId }, corretor))
		expect((bloqueado.error as BaseError).code).toBe('CREDITO_NAO_LIBERADO')
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	/** Task 58: o Serasa saiu do fluxo, e a jornada em `CPF_INFORMADO` não espera mais consulta nenhuma. */
	it('jornada parada em CPF_INFORMADO, sem lead vivo, inicia normalmente', async () => {
		const interesseId = await cenario()
		await jornadas.save(Jornada.create({ clienteId }))

		const { id } = await usecase().execute({ interesseId }, corretor)

		expect(id).toBeString()
	})

	/**
	 * Task 60: o lead é a porta de entrada de todo cliente, e não trava mais a negociação. Até ali (task 18)
	 * o lead vivo esperava a liberação com motivo; com um lead para cada cliente, isso travaria todos.
	 */
	it('cliente com lead vivo inicia normalmente, mesmo sem jornada', async () => {
		const interesseId = await cenario()
		await leads.save(Lead.create({ clienteId }))

		const { id } = await usecase().execute({ interesseId }, corretor)

		expect(id).toBeString()
	})

	it('crédito liberado, ou cliente do Hub sem jornada, inicia normalmente', async () => {
		const jornada = Jornada.create({ clienteId })
		jornada.serasaLiberou()
		await jornadas.save(jornada)

		const { id } = await usecase().execute({ interesseId: await cenario() }, corretor)

		expect(id).toBeString()
	})

	/** Task 93 (reunião de 08/10): sem unidade, nada sai do estoque, e outro cliente negocia o mesmo prédio. */
	describe('sem unidade', () => {
		const prontoSemUnidade = async (cliente: string, corretorId = CORRETOR) => {
			const interesse = Interesse.criar({
				clienteId: cliente,
				empreendimentoId: EMPREENDIMENTO,
				preferenciaAndar: PreferenciaAndar.TERREO,
				corretorId,
			})
			interesse.escolherUnidade()
			await interesses.save(interesse)
			return interesse.id.value
		}

		it('nasce com o empreendimento e a preferência, sem tocar no estoque', async () => {
			const interesseId = await prontoSemUnidade(clienteId)

			const { id } = await usecase().execute({ interesseId }, corretor)

			const negociacao = await negociacoes.findById(id)
			expect(negociacao?.unidadeId).toBeNull()
			expect(negociacao?.empreendimentoId?.value).toBe(EMPREENDIMENTO)
			expect(negociacao?.preferenciaAndar).toBe(PreferenciaAndar.TERREO)
			expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.DISPONIVEL)
			expect((await interesses.findById(interesseId))?.estado).toBe(EstadoInteresse.CONVERTIDO)
		})

		/**
		 * Review da #223: o interesse nasceu com o prédio publicado, e o Gerente o tirou de venda depois. A
		 * B07 já o mostra "Fora de venda"; sem unidade, era o prédio que ninguém mais conferia.
		 */
		it('recusa o prédio que o Gerente tirou de venda depois do interesse', async () => {
			const interesseId = await prontoSemUnidade(clienteId)
			await empreendimentos.updatePublicacao(EMPREENDIMENTO, false)

			const { error } = await tryCatchAsync(() => usecase().execute({ interesseId }, corretor))

			expect((error as BaseError).code).toBe('EMPREENDIMENTO_INDISPONIVEL')
			expect((await interesses.findById(interesseId))?.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
		})

		it('o interesse de outro cliente no mesmo prédio continua vivo', async () => {
			const outro = Cliente.create({ cpf: '11144477735', corretorId: CORRETOR })
			await clientes.save(outro)
			const doOutro = await prontoSemUnidade(outro.id.value)
			const interesseId = await prontoSemUnidade(clienteId)

			await usecase().execute({ interesseId }, corretor)

			expect((await interesses.findById(doOutro))?.estaVivo).toBe(true)
		})
	})
})
