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
import { RegistrarInteresseDoCorretor } from '@interesse/usecases'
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
import { erroDe } from '@test/support/erro'
import { Visita } from '@visita/entities'
import { MockVisitaRepository } from '@visita/repositories'
import { AbrirNegociacaoDireta } from './AbrirNegociacaoDireta'
import { IniciarNegociacao } from './IniciarNegociacao'

/**
 * Sem a identidade ligada (R2 da task 29, frente 4): estes testes são da trava do bureau, e o cliente do `Cliente.create` é do
 * app. A trava da pré-aprovação, com a identidade ligada, está em `TravaDaPreAprovacao.test.ts`.
 */
const identidadeDesligada = () => Object.assign(new MockProvaDeVidaProvider(), { configurado: false })

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outro = { usuario: { id: OUTRO, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

/** 28/09: o corretor abre a negociação direto do cliente, escolhendo a unidade num passo só. */
describe('AbrirNegociacaoDireta', () => {
	let negociacoes: MockNegociacaoRepository
	let interesses: MockInteresseRepository
	let unidades: MockUnidadeRepository
	let clientes: MockClienteRepository
	let jornadas: MockJornadaRepository
	let leads: MockLeadRepository
	let visitas: MockVisitaRepository
	let empreendimentos: MockEmpreendimentoRepository
	let clienteId: string
	let unidadeId: string

	const usecase = () =>
		new AbrirNegociacaoDireta(
			clientes,
			interesses,
			jornadas,
			visitas,
			new RegistrarInteresseDoCorretor(
				interesses,
				clientes,
				unidades,
				empreendimentos,
				new MockUsuarioRepository(),
			),
			new IniciarNegociacao(
				negociacoes,
				interesses,
				unidades,
				jornadas,
				clientes,
				empreendimentos,
				identidadeDesligada(),
				new MockUsuarioRepository(),
			),
			identidadeDesligada(),
			new MockUsuarioRepository(),
		)

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		negociacoes = new MockNegociacaoRepository()
		interesses = new MockInteresseRepository()
		unidades = new MockUnidadeRepository()
		clientes = new MockClienteRepository()
		jornadas = new MockJornadaRepository()
		leads = new MockLeadRepository(clientes)
		visitas = new MockVisitaRepository()
		empreendimentos = new MockEmpreendimentoRepository()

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

	it('sem interesse: registra, escolhe a unidade e abre a negociação', async () => {
		const { id } = await usecase().execute({ clienteId, unidadeId }, corretor)

		const negociacao = await negociacoes.findById(id)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		const interesse = await interesses.findById(negociacao?.interesseId?.value ?? '')
		expect(interesse?.estado).toBe(EstadoInteresse.CONVERTIDO)
		expect((await eventosDe('abrir_negociacao_direta'))[0]).toMatchObject({
			entidade: 'interesse',
			clienteId,
			dados: { unidadeId, estado: EstadoInteresse.UNIDADE_ESCOLHIDA },
		})
		expect(await eventosDe('registrar_interesse_do_corretor')).toHaveLength(1)
		expect(await eventosDe('iniciar_negociacao')).toHaveLength(1)
	})

	it('com interesse vivo naquela unidade, reaproveita ele (sem passar por contato e visita)', async () => {
		const existente = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR })
		await interesses.save(existente)

		await usecase().execute({ clienteId, unidadeId }, corretor)

		expect((await interesses.findById(existente.id.value))?.estado).toBe(EstadoInteresse.CONVERTIDO)
		expect(await eventosDe('registrar_interesse_do_corretor')).toHaveLength(0)
	})

	it('cliente de outra carteira é como se não existisse', async () => {
		const { error } = await tryCatchAsync(() => usecase().execute({ clienteId, unidadeId }, outro))

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('unidade fora do estoque é recusada e nada fica pela metade', async () => {
		const unidade = await unidades.findById(unidadeId)
		unidade?.entrarEmNegociacao()
		if (unidade) await unidades.save(unidade)

		const { error } = await tryCatchAsync(() => usecase().execute({ clienteId, unidadeId }, corretor))

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
		expect(await negociacoes.findAtivaDoCliente(clienteId)).toBeNull()
	})

	/** Review do Codex na #97: abrir direto não pode pular a regra de crédito do "liberar continuação". */
	it('jornada bloqueada pelo bureau (antes da task 58) é recusada até o lead ser liberado', async () => {
		const jornada = Jornada.create({ clienteId })
		jornada.serasaBloqueou()
		await jornadas.save(jornada)
		const bloqueado = await tryCatchAsync(() => usecase().execute({ clienteId, unidadeId }, corretor))
		expect((bloqueado.error as BaseError).code).toBe('CREDITO_NAO_LIBERADO')
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	/** Task 58: o Serasa saiu do fluxo, e a jornada em `CPF_INFORMADO` não espera mais consulta nenhuma. */
	it('jornada parada em CPF_INFORMADO, sem lead vivo, abre normalmente', async () => {
		await jornadas.save(Jornada.create({ clienteId }))

		const { id } = await usecase().execute({ clienteId, unidadeId }, corretor)

		expect((await negociacoes.findById(id))?.etapa).toBe(EtapaNegociacao.INICIADA)
	})

	/** Task 60: o lead é a porta de entrada de todo cliente, e o lead vivo não segura mais a negociação. */
	it('cliente com lead vivo abre normalmente', async () => {
		await leads.save(Lead.create({ clienteId }))

		const { id } = await usecase().execute({ clienteId, unidadeId }, corretor)

		expect((await negociacoes.findById(id))?.etapa).toBe(EtapaNegociacao.INICIADA)
	})

	it('crédito liberado abre normalmente', async () => {
		const jornada = Jornada.create({ clienteId })
		jornada.serasaLiberou()
		await jornadas.save(jornada)

		const { id } = await usecase().execute({ clienteId, unidadeId }, corretor)

		expect((await negociacoes.findById(id))?.etapa).toBe(EtapaNegociacao.INICIADA)
	})

	/** Review do Codex na #97: a visita marcada seguiria mandando lembrete depois da negociação. */
	it('com visita agendada no interesse, recusa até a visita ser concluída ou cancelada', async () => {
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR })
		interesse.avancar()
		interesse.avancar()
		await interesses.save(interesse)
		await visitas.save(
			Visita.criar({
				interesseId: interesse.id.value,
				clienteId,
				unidadeId,
				corretorId: CORRETOR,
				inicioEm: new Date(Date.now() + 24 * 60 * 60 * 1000),
				local: 'Stand de vendas',
			}),
		)

		const { error } = await tryCatchAsync(() => usecase().execute({ clienteId, unidadeId }, corretor))

		expect((error as BaseError).code).toBe('VISITA_AGENDADA_EM_ABERTO')
		expect((await interesses.findById(interesse.id.value))?.estado).toBe(EstadoInteresse.VISITA_AGENDADA)
	})

	/** #343 (gerente opera como corretor): o Gerente abre a negociação do cliente de outra carteira; o correspondente segue de fora. */
	it('o Gerente abre a negociação do cliente de outra carteira, e o correspondente é recusado', async () => {
		const { id } = await usecase().execute({ clienteId, unidadeId }, gerente)
		expect(await negociacoes.findById(id)).toBeTruthy()

		const doCorrespondente = await tryCatchAsync(() =>
			usecase().execute(
				{ clienteId, unidadeId },
				{ usuario: { id: CORRETOR, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
			),
		)
		expect((doCorrespondente.error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	/** Task 93 (reunião de 08/10): o corretor escolhe o empreendimento e a preferência de andar, sem unidade. */
	it('abre pelo empreendimento e a preferência, sem unidade e sem tocar no estoque', async () => {
		const predio = Empreendimento.criar({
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
		})
		predio.publicar()
		await empreendimentos.save(predio)

		const { id } = await usecase().execute(
			{ clienteId, empreendimentoId: predio.id.value, preferenciaAndar: PreferenciaAndar.TERREO },
			corretor,
		)

		const negociacao = await negociacoes.findById(id)
		expect(negociacao?.unidadeId).toBeNull()
		expect(negociacao?.empreendimentoId?.value).toBe(predio.id.value)
		expect(negociacao?.preferenciaAndar).toBe(PreferenciaAndar.TERREO)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	/**
	 * Review da #223: o interesse vivo no mesmo prédio é reaproveitado, e a preferência dele ia para a
	 * negociação. O corretor pedia "último andar" e abria uma negociação de térreo, sem aviso.
	 */
	it('reaproveita o interesse vivo no mesmo prédio com a preferência pedida agora', async () => {
		const predio = Empreendimento.criar({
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
		})
		predio.publicar()
		await empreendimentos.save(predio)
		const existente = Interesse.criar({
			clienteId,
			empreendimentoId: predio.id.value,
			preferenciaAndar: PreferenciaAndar.TERREO,
			corretorId: CORRETOR,
		})
		await interesses.save(existente)

		const { id } = await usecase().execute(
			{ clienteId, empreendimentoId: predio.id.value, preferenciaAndar: PreferenciaAndar.ULTIMO },
			corretor,
		)

		expect((await negociacoes.findById(id))?.preferenciaAndar).toBe(PreferenciaAndar.ULTIMO)
		expect((await interesses.findById(existente.id.value))?.estado).toBe(EstadoInteresse.CONVERTIDO)
	})

	/**
	 * Review da #332: o "Iniciar negociação" da B16 abre direto porque o cliente tinha um só interesse vivo. Com o
	 * `interesseId` desse interesse no pedido, a abertura confere, na transação, que ele ainda é o único vivo e que o
	 * empreendimento e o andar são os mesmos; outra aba que mexeu nos interesses depois da leitura da B16 dá 409.
	 */
	describe('com o interesseId do interesse vivo único (B16)', () => {
		const publicarPredio = async () => {
			const predio = Empreendimento.criar({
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
			})
			predio.publicar()
			await empreendimentos.save(predio)
			return predio.id.value
		}
		let predio: string
		let lido: Interesse

		beforeEach(async () => {
			predio = await publicarPredio()
			lido = Interesse.criar({
				clienteId,
				empreendimentoId: predio,
				preferenciaAndar: PreferenciaAndar.TERREO,
				corretorId: CORRETOR,
			})
			await interesses.save(lido)
		})

		const pedido = () => ({
			clienteId,
			empreendimentoId: predio,
			preferenciaAndar: PreferenciaAndar.TERREO,
			interesseId: lido.id.value,
		})

		const semNegociacaoNemInteresseNovo = async () => {
			expect(await negociacoes.findAtivaDoCliente(clienteId)).toBeNull()
			expect(await eventosDe('registrar_interesse_do_corretor')).toHaveLength(0)
			expect(await eventosDe('abrir_negociacao_direta')).toHaveLength(0)
		}

		it('ainda o único vivo, com o mesmo empreendimento e andar: abre por ele', async () => {
			const { id } = await usecase().execute(pedido(), corretor)

			expect((await negociacoes.findById(id))?.interesseId?.value).toBe(lido.id.value)
			expect((await interesses.findById(lido.id.value))?.estado).toBe(EstadoInteresse.CONVERTIDO)
			expect(await eventosDe('registrar_interesse_do_corretor')).toHaveLength(0)
		})

		it('outra aba registrou um segundo interesse: 409 INTERESSE_MUDOU, e nada abre', async () => {
			const outroPredio = await publicarPredio()
			await interesses.save(
				Interesse.criar({
					clienteId,
					empreendimentoId: outroPredio,
					preferenciaAndar: PreferenciaAndar.ULTIMO,
					corretorId: CORRETOR,
				}),
			)

			const erro = await erroDe(usecase().execute(pedido(), corretor))

			expect(erro.code).toBe('INTERESSE_MUDOU')
			expect((await interesses.findById(lido.id.value))?.estado).toBe(lido.estado)
			await semNegociacaoNemInteresseNovo()
		})

		it('outra aba trocou o andar do interesse: 409 INTERESSE_MUDOU, sem abrir no andar velho', async () => {
			const mudado = await interesses.findById(lido.id.value)
			mudado?.preferir(PreferenciaAndar.ULTIMO)
			if (mudado) await interesses.save(mudado)

			const erro = await erroDe(usecase().execute(pedido(), corretor))

			expect(erro.code).toBe('INTERESSE_MUDOU')
			expect((await interesses.findById(lido.id.value))?.preferenciaAndar).toBe(PreferenciaAndar.ULTIMO)
			await semNegociacaoNemInteresseNovo()
		})

		it('outra aba encerrou o interesse: 409 INTERESSE_MUDOU, sem registrar um novo no lugar', async () => {
			const encerrado = await interesses.findById(lido.id.value)
			encerrado?.encerrar()
			if (encerrado) await interesses.save(encerrado)

			const erro = await erroDe(usecase().execute(pedido(), corretor))

			expect(erro.code).toBe('INTERESSE_MUDOU')
			expect(await interesses.findVivosDoCliente(clienteId)).toHaveLength(0)
			await semNegociacaoNemInteresseNovo()
		})

		it('o interesse foi encerrado e outro nasceu no mesmo alvo: 409 INTERESSE_MUDOU (confere o id, não o alvo)', async () => {
			const encerrado = await interesses.findById(lido.id.value)
			encerrado?.encerrar()
			if (encerrado) await interesses.save(encerrado)
			const novo = Interesse.criar({
				clienteId,
				empreendimentoId: predio,
				preferenciaAndar: PreferenciaAndar.TERREO,
				corretorId: CORRETOR,
			})
			await interesses.save(novo)

			const erro = await erroDe(usecase().execute(pedido(), corretor))

			expect(erro.code).toBe('INTERESSE_MUDOU')
			expect((await interesses.findById(novo.id.value))?.estado).toBe(novo.estado)
			await semNegociacaoNemInteresseNovo()
		})

		it('o pedido com outro empreendimento que o do interesse: 409 INTERESSE_MUDOU', async () => {
			const outroPredio = await publicarPredio()

			const erro = await erroDe(usecase().execute({ ...pedido(), empreendimentoId: outroPredio }, corretor))

			expect(erro.code).toBe('INTERESSE_MUDOU')
			await semNegociacaoNemInteresseNovo()
		})
	})
})
