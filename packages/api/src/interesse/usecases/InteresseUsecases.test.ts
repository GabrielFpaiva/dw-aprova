import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { MockUsuarioRepository } from '@equipe/repositories'
import { Empreendimento, Unidade } from '@estoque/entities'
import { PreferenciaAndar } from '@estoque/enums'
import { MockEmpreendimentoRepository, MockUnidadeRepository } from '@estoque/repositories'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import {
	AvancarInteresse,
	carregarNoAlcance,
	EncerrarInteresse,
	ListarInteresses,
	RegistrarInteresse,
	RegistrarInteresseDoCorretor,
} from './index'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = {
	usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR },
}
/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

const novaUnidade = () =>
	Unidade.criar({
		empreendimentoId: EMPREENDIMENTO,
		bloco: 'A',
		numero: '101',
		andar: 1,
		planta: '2Q',
		quartos: 2,
		metragem: 48,
		valor: '180000.00',
	})

describe('interesse · usecases', () => {
	let interesses: MockInteresseRepository
	let clientes: MockClienteRepository
	let unidades: MockUnidadeRepository
	let clienteId: string
	let unidadeId: string

	beforeEach(async () => {
		// Os repositórios são Mock, mas o evento vai ao Postgres pela transação do `Handler`.
		await truncar(['evento_auditoria'])
		interesses = new MockInteresseRepository()
		clientes = new MockClienteRepository()
		unidades = new MockUnidadeRepository()

		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR })
		await clientes.save(cliente)
		clienteId = cliente.id.value

		const unidade = novaUnidade()
		await unidades.save(unidade)
		unidadeId = unidade.id.value
	})

	const registrar = () =>
		new RegistrarInteresse(interesses, clientes, unidades, new MockEmpreendimentoRepository()).execute(
			{ unidadeId },
			{ clienteId },
		)

	it('o app registra o interesse e ele nasce RECEBIDO', async () => {
		const { id } = await registrar()

		expect((await interesses.findById(id))?.estado).toBe(EstadoInteresse.RECEBIDO)
	})

	/** O `clienteId` sai do token. Aceitá-lo no corpo deixaria qualquer um falar pelo outro. */
	it('sem token de cliente, ninguém registra interesse', async () => {
		const { error } = await tryCatchAsync(() =>
			new RegistrarInteresse(interesses, clientes, unidades, new MockEmpreendimentoRepository()).execute(
				{ unidadeId },
				{},
			),
		)

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('copia o corretor da carteira no nascimento', async () => {
		const { id } = await registrar()

		expect((await interesses.findById(id))?.corretorId?.value).toBe(CORRETOR)
	})

	it('não registra interesse em unidade que já saiu do estoque', async () => {
		const unidade = await unidades.findById(unidadeId)
		if (!unidade) throw new Error('unidade não semeada')
		unidade.entrarEmNegociacao()
		await unidades.save(unidade)

		const { error } = await tryCatchAsync(registrar)

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
	})

	/**
	 * `publicado` é o que o app mostra (#141, item 42), e o `Tenho interesse` não conferia: pela API,
	 * o app registrava interesse em unidade de empreendimento oculto (decisões da supertask de 29/09,
	 * item 10).
	 */
	it('não registra interesse em unidade de empreendimento que não está publicado', async () => {
		unidades.ocultarEmpreendimento(EMPREENDIMENTO)

		const { error } = await tryCatchAsync(registrar)

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
		expect(await interesses.findVivosDoCliente(clienteId)).toHaveLength(0)
	})

	it('o corretor avança a própria fila', async () => {
		const { id } = await registrar()

		const { estado } = await new AvancarInteresse(interesses).execute({ id }, corretor)

		expect(estado).toBe(EstadoInteresse.CONTATO_REALIZADO)
	})

	/** Anexo B, item 21: duas abas abertas avançavam duas etapas com um clique em cada. */
	it('com a etapa esperada, recusa o interesse que já mudou de etapa', async () => {
		const { id } = await registrar()
		await new AvancarInteresse(interesses).execute({ id, de: EstadoInteresse.RECEBIDO }, corretor)

		const { error } = await tryCatchAsync(() =>
			new AvancarInteresse(interesses).execute({ id, de: EstadoInteresse.RECEBIDO }, corretor),
		)

		expect((error as BaseError).code).toBe('INTERESSE_MUDOU_DE_ETAPA')
		expect((await interesses.findById(id))?.estado).toBe(EstadoInteresse.CONTATO_REALIZADO)
	})

	it('depois do contato, avançar marca a unidade escolhida, e não a visita sem visita', async () => {
		const { id } = await registrar()
		await new AvancarInteresse(interesses).execute({ id }, corretor)

		const { estado } = await new AvancarInteresse(interesses).execute({ id }, corretor)

		expect(estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
	})

	it('o corretor não mexe no interesse de outra carteira', async () => {
		const { id } = await registrar()

		const { error } = await tryCatchAsync(() =>
			new AvancarInteresse(interesses).execute({ id }, outroCorretor),
		)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ENCONTRADO')
	})

	/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
	it('o Gerente não avança interesse', async () => {
		const { id } = await registrar()

		const { error } = await tryCatchAsync(() => new AvancarInteresse(interesses).execute({ id }, gerente))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	/**
	 * Chamada direta na função, e não pelo `Handler`: hoje os três chamadores declaram
	 * `papeis` sem CORRESPONDENTE e a rota barra antes, então um teste que passe pela rota
	 * provaria a guarda de fora, não esta. A de dentro é a que sobra no dia em que o papel
	 * entrar num desses `papeis`, ou em que alguém chamar `carregarNoAlcance` de outro módulo.
	 */
	it('o correspondente não alcança interesse nenhum por id', async () => {
		const { id } = await registrar()

		const { error } = await tryCatchAsync(() =>
			carregarNoAlcance(interesses, id, {
				id: CORRESPONDENTE,
				email: 'correspondente@dw.com',
				papel: Papel.CORRESPONDENTE,
			}),
		)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ENCONTRADO')
	})

	it('encerrar marca NAO_SELECIONADO', async () => {
		const { id } = await registrar()

		const { estado } = await new EncerrarInteresse(interesses).execute({ id }, corretor)

		expect(estado).toBe(EstadoInteresse.NAO_SELECIONADO)
	})

	it('registrar, avançar e encerrar deixam evento, cada um com o estado em que o interesse ficou', async () => {
		const { id } = await registrar()
		await new AvancarInteresse(interesses).execute({ id }, corretor)
		await new EncerrarInteresse(interesses).execute({ id }, corretor)

		expect((await eventosDe('registrar_interesse'))[0]).toMatchObject({
			entidadeId: id,
			clienteId,
			autorTipo: 'CLIENTE',
			dados: { unidadeId, estado: EstadoInteresse.RECEBIDO },
		})
		expect((await eventosDe('avancar_interesse'))[0]?.dados).toEqual({
			unidadeId,
			empreendimentoId: EMPREENDIMENTO,
			preferenciaAndar: null,
			estado: EstadoInteresse.CONTATO_REALIZADO,
		})
		expect((await eventosDe('encerrar_interesse'))[0]?.dados).toEqual({
			unidadeId,
			empreendimentoId: EMPREENDIMENTO,
			preferenciaAndar: null,
			estado: EstadoInteresse.NAO_SELECIONADO,
		})
	})

	it('o cliente não opera o Hub', async () => {
		await registrar()

		const { error } = await tryCatchAsync(() =>
			new ListarInteresses(interesses).execute(
				{},
				{ usuario: { id: clienteId, email: 'c@dw.com', papel: Papel.CLIENTE } },
			),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('a fila do corretor traz o que é dele', async () => {
		await registrar()

		const { interesses: fila } = await new ListarInteresses(interesses).execute({}, corretor)

		expect(fila).toHaveLength(1)
		expect(fila[0]?.unidadeId).toBe(unidadeId)
	})

	/** Hub sem admin: o Gerente lê a fila de qualquer carteira (decisão 11). */
	it('o Gerente lista os interesses de qualquer carteira', async () => {
		await registrar()

		const lidos = await new ListarInteresses(interesses).execute({}, gerente)

		expect(Array.isArray(lidos.interesses)).toBe(true)
	})

	/**
	 * Lacuna 3 da spec, fechada em 28/09: o cliente cadastrado no Hub não tem o app aberto, então o
	 * corretor registra o interesse por ele, na própria carteira.
	 */
	describe('o corretor registra o interesse do cliente', () => {
		const pelo = (ctx: object, extra: Record<string, unknown> = {}) =>
			new RegistrarInteresseDoCorretor(
				interesses,
				clientes,
				unidades,
				new MockEmpreendimentoRepository(),
				new MockUsuarioRepository(),
			).execute({ clienteId, unidadeId, ...extra }, ctx)

		it('nasce RECEBIDO, na carteira de quem registrou, e deixa evento', async () => {
			const { id } = await pelo(corretor, { observacao: 'quer andar baixo' })

			const salvo = await interesses.findById(id)
			expect(salvo?.estado).toBe(EstadoInteresse.RECEBIDO)
			expect(salvo?.corretorId?.value).toBe(CORRETOR)
			expect(salvo?.clienteId.value).toBe(clienteId)
			const [evento] = await eventosDe('registrar_interesse_do_corretor')
			expect(evento?.clienteId).toBe(clienteId)
		})

		it('cliente de outra carteira é como se não existisse', async () => {
			const { error } = await tryCatchAsync(() => pelo(outroCorretor))

			expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
			expect(await interesses.findVivosDoCliente(clienteId)).toHaveLength(0)
		})

		it('unidade fora do estoque é recusada', async () => {
			const unidade = await unidades.findById(unidadeId)
			if (!unidade) throw new Error('unidade não semeada')
			unidade.entrarEmNegociacao()
			await unidades.save(unidade)

			const { error } = await tryCatchAsync(() => pelo(corretor))

			expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
		})

		/** O corretor só negocia o que está à venda: pré-lançamento é o que o Gerente ainda não publicou (item 3). */
		it('unidade de empreendimento em pré-lançamento é recusada', async () => {
			unidades.ocultarEmpreendimento(EMPREENDIMENTO)

			const { error } = await tryCatchAsync(() => pelo(corretor))

			expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
			expect(await interesses.findVivosDoCliente(clienteId)).toHaveLength(0)
		})

		/** #343 (gerente opera como corretor): o Gerente registra o interesse do cliente da carteira de outro. */
		it('o Gerente registra o interesse do cliente de outra carteira', async () => {
			const { id } = await pelo(gerente)

			expect(await interesses.findById(id)).toBeTruthy()
		})

		it('o correspondente não registra o interesse do cliente', async () => {
			const { error } = await tryCatchAsync(() =>
				pelo({ usuario: { id: ADMIN_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }),
			)

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		})
	})
})

/** Task 93 (reunião de 08/10): o cliente escolhe o empreendimento e a preferência de andar, sem unidade. */
describe('interesse · pelo empreendimento', () => {
	let interesses: MockInteresseRepository
	let clientes: MockClienteRepository
	let empreendimentos: MockEmpreendimentoRepository
	let clienteId: string
	let publicado: string
	let oculto: string

	const empreendimento = async (publicar: boolean) => {
		const e = Empreendimento.criar({
			nome: 'Residencial Atlântico',
			endereco: {
				logradouro: 'Av. A',
				numero: '1',
				bairro: 'B',
				cidade: 'João Pessoa',
				uf: 'PB',
				cep: '58000-000',
			},
			descricao: '',
			caracteristicas: [],
			galeria: [],
			valor: '250000',
		})
		if (publicar) e.publicar()
		await empreendimentos.save(e)
		return e.id.value
	}

	const registrar = (input: Record<string, unknown>) =>
		new RegistrarInteresse(interesses, clientes, new MockUnidadeRepository(), empreendimentos).execute(
			input as never,
			{ clienteId },
		)

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		interesses = new MockInteresseRepository()
		clientes = new MockClienteRepository()
		empreendimentos = new MockEmpreendimentoRepository()
		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR })
		await clientes.save(cliente)
		clienteId = cliente.id.value
		publicado = await empreendimento(true)
		oculto = await empreendimento(false)
	})

	it('registra o empreendimento e a preferência, sem unidade', async () => {
		const { id } = await registrar({ empreendimentoId: publicado, preferenciaAndar: PreferenciaAndar.ULTIMO })

		const interesse = await interesses.findById(id)
		expect(interesse?.unidadeId).toBeNull()
		expect(interesse?.empreendimentoId?.value).toBe(publicado)
		expect(interesse?.preferenciaAndar).toBe(PreferenciaAndar.ULTIMO)
		expect((await eventosDe('registrar_interesse'))[0]?.dados).toEqual({
			empreendimentoId: publicado,
			preferenciaAndar: PreferenciaAndar.ULTIMO,
			unidadeId: null,
			estado: EstadoInteresse.RECEBIDO,
		})
	})

	it('recusa o empreendimento que o Gerente ocultou', async () => {
		const { error } = await tryCatchAsync(() =>
			registrar({ empreendimentoId: oculto, preferenciaAndar: PreferenciaAndar.TERREO }),
		)

		expect((error as BaseError).code).toBe('EMPREENDIMENTO_INDISPONIVEL')
	})

	it('recusa o pedido sem a preferência de andar', async () => {
		const { error } = await tryCatchAsync(() => registrar({ empreendimentoId: publicado }))

		expect(error).toBeDefined()
		expect(await interesses.findVivosDoCliente(clienteId)).toHaveLength(0)
	})

	/**
	 * Review da #225 (P2 do Codex): o cliente já tinha interesse vivo no prédio e o corretor escolheu outro
	 * andar na B10. O índice parcial recusava o segundo com `INTERESSE_JA_REGISTRADO`, a tela tratava como
	 * sucesso, e a preferência nova se perdia. Agora o interesse vivo do mesmo prédio troca de andar.
	 */
	it('o corretor escolhe outro andar no mesmo prédio: o interesse vivo troca a preferência', async () => {
		const pelo = (preferenciaAndar: PreferenciaAndar) =>
			new RegistrarInteresseDoCorretor(
				interesses,
				clientes,
				new MockUnidadeRepository(),
				empreendimentos,
				new MockUsuarioRepository(),
			).execute({ clienteId, empreendimentoId: publicado, preferenciaAndar }, corretor)

		const primeiro = await pelo(PreferenciaAndar.TERREO)
		const segundo = await pelo(PreferenciaAndar.ULTIMO)

		expect(segundo.id).toBe(primeiro.id)
		const vivos = await interesses.findVivosDoCliente(clienteId)
		expect(vivos).toHaveLength(1)
		expect(vivos[0]?.preferenciaAndar).toBe(PreferenciaAndar.ULTIMO)
	})

	/**
	 * Revisão da task 118, achado 2: o mesmo andar de novo não muda nada e saía sem auditoria, e o `Handler` respondia
	 * 500 (`AUDITORIA_NAO_REGISTRADA`). Volta a resposta de antes da #225, que a B10 trata como sucesso.
	 */
	it('o corretor repete o mesmo andar no mesmo prédio: INTERESSE_JA_REGISTRADO', async () => {
		const pelo = (preferenciaAndar: PreferenciaAndar) =>
			new RegistrarInteresseDoCorretor(
				interesses,
				clientes,
				new MockUnidadeRepository(),
				empreendimentos,
				new MockUsuarioRepository(),
			).execute({ clienteId, empreendimentoId: publicado, preferenciaAndar }, corretor)

		await pelo(PreferenciaAndar.TERREO)
		const { error } = await tryCatchAsync(() => pelo(PreferenciaAndar.TERREO))

		expect((error as BaseError).code).toBe('INTERESSE_JA_REGISTRADO')
		expect(await interesses.findVivosDoCliente(clienteId)).toHaveLength(1)
	})
})
