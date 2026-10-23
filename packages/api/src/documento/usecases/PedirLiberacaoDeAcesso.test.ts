import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import {
	ConcessoesDeAcessoAoDocumento,
	MockAcessoDocumentoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from '@documento/repositories'
import { MockUnidadeRepository } from '@estoque/repositories'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TipoSolicitacao } from '@solicitacao/enums'
import { MockSolicitacaoRepository } from '@solicitacao/repositories'
import { AbrirSolicitacao, AprovarSolicitacao } from '@solicitacao/usecases'
import { truncar } from '@test/support'
import { ObterDocumento } from './ObterDocumento'
import { PedirLiberacaoDeAcesso } from './PedirLiberacaoDeAcesso'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const ADMIN = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: Papel.GERENTE } }

const DIA = 24 * 60 * 60 * 1000

/**
 * `PedirLiberacaoDeAcesso` é `AbrirSolicitacao` com o tipo fixo — o teste cobre a tradução
 * de entrada/saída (`negociacaoId`+`motivo` → `solicitacaoId`, sem `tipo` nem
 * `unidadeNovaId` na entrada) e prova que ele delega, e não duplica, a regra de negócio: o
 * caminho feliz e um erro do `AbrirSolicitacao` de verdade chegam sem alteração.
 *
 * Usa a implementação real de `ConcessoesDeAcesso` (`ConcessoesDeAcessoAoDocumento`), não um
 * fake — este arquivo mora em `documento`, então pode montar o par inteiro do jeito que
 * `src/index.ts` monta em produção, e é aqui que a conta real dos 30 dias entra em jogo.
 */
describe('PedirLiberacaoDeAcesso — o "Pedir ao admin" da B09', () => {
	let solicitacoes: MockSolicitacaoRepository
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let acessos: MockAcessoDocumentoRepository
	let concessoes: ConcessoesDeAcessoAoDocumento
	let processos: MockProcessoCaixaRepository
	let abrirSolicitacao: AbrirSolicitacao
	let pedirLiberacaoDeAcesso: PedirLiberacaoDeAcesso

	beforeEach(() => {
		solicitacoes = new MockSolicitacaoRepository()
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()
		acessos = new MockAcessoDocumentoRepository()
		concessoes = new ConcessoesDeAcessoAoDocumento(acessos)
		processos = new MockProcessoCaixaRepository(negociacoes)
		abrirSolicitacao = new AbrirSolicitacao(solicitacoes, negociacoes, concessoes)
		pedirLiberacaoDeAcesso = new PedirLiberacaoDeAcesso(abrirSolicitacao)
	})

	const negociacaoEncerradaHa = async (dias: number) => {
		const negociacao = Negociacao.restore({
			id: crypto.randomUUID(),
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
			etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
			encerradaEm: new Date(Date.now() - dias * DIA),
			// o que a negociação teria gravado ao encerrar: o prazo padrão, 30 dias
			acessoCorretorAte: new Date(new Date(Date.now() - dias * DIA).getTime() + 30 * 24 * 60 * 60 * 1000),
			motivoEncerramento: null,
		})
		await negociacoes.save(negociacao)
		return negociacao.id.value
	}

	it('devolve solicitacaoId, não id — a saída é a deste usecase, não a de AbrirSolicitacao', async () => {
		const negociacaoId = await negociacaoEncerradaHa(90)

		const resultado = await pedirLiberacaoDeAcesso.execute(
			{ negociacaoId, motivo: 'preciso conferir um dado com a Caixa' },
			corretor,
		)

		expect(typeof resultado.solicitacaoId).toBe('string')
		expect(await solicitacoes.findPendenteDaNegociacao(negociacaoId)).not.toBeNull()
	})

	/**
	 * `tipo` não é campo de entrada deste usecase — é fixo dentro do `handle`. Mesmo que o
	 * chamador tente mandar outro no corpo (o `Router` monta a entrada a partir do JSON), o
	 * schema desta classe não declara o campo, e é sempre `LIBERACAO_DE_ACESSO` que chega em
	 * `AbrirSolicitacao`.
	 */
	it('ignora um `tipo` estranho no corpo — quem decide o tipo é o usecase, não o chamador', async () => {
		const negociacaoId = await negociacaoEncerradaHa(90)

		const resultado = await pedirLiberacaoDeAcesso.execute(
			{ negociacaoId, motivo: 'preciso conferir um dado', tipo: 'TROCA_DE_UNIDADE' },
			corretor,
		)

		const pendente = await solicitacoes.findPendenteDaNegociacao(negociacaoId)
		expect(pendente?.tipo).toBe(TipoSolicitacao.LIBERACAO_DE_ACESSO)
		expect(resultado.solicitacaoId).toBeDefined()
	})

	/** Delega o erro de `AbrirSolicitacao`, sem reescrever a regra aqui. */
	it('negociação ainda aberta é recusada com o mesmo erro de AbrirSolicitacao', async () => {
		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)

		const { error } = await tryCatchAsync(() =>
			pedirLiberacaoDeAcesso.execute(
				{ negociacaoId: negociacao.id.value, motivo: 'preciso conferir um dado' },
				corretor,
			),
		)

		expect((error as BaseError).code).toBe('NEGOCIACAO_NAO_ENCERRADA')
	})

	/** Com o prazo comum ainda correndo, o port recusa mesmo com a conta real de `alcanca`. */
	it('negociação encerrada há poucos dias é recusada — o prazo comum não expirou', async () => {
		const negociacaoId = await negociacaoEncerradaHa(10)

		const { error } = await tryCatchAsync(() =>
			pedirLiberacaoDeAcesso.execute({ negociacaoId, motivo: 'preciso conferir um dado' }, corretor),
		)

		expect((error as BaseError).code).toBe('NEGOCIACAO_NAO_ENCERRADA')
	})

	/**
	 * O round trip inteiro, através do port invertido: pedir, aprovar, e o corretor volta a
	 * alcançar o documento de verdade via `ObterDocumento` — não só `AcessoDocumentoRepository.
	 * temConcessaoViva` isolado. Prova que `ConcessoesDeAcessoAoDocumento.conceder` grava
	 * exatamente o que `carregarNoAlcance`/`contextoDoDocumento` depois lê.
	 */
	it('aprovar concede pelo port, e o corretor volta a alcançar o documento', async () => {
		const negociacaoId = await negociacaoEncerradaHa(90)

		const clientes = new MockClienteRepository()
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: CORRETOR,
			}),
		)

		const documentos = new MockDocumentoRepository()
		const documento = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId,
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1_000,
			anexadoPor: CORRETOR,
			tentativa: 1,
		})
		documento.confirmarEnvio()
		await documentos.save(documento)

		const eventos = new MockEventoDocumentoRepository()
		const obter = (ctx = corretor) =>
			new ObterDocumento(
				documentos,
				negociacoes,
				clientes,
				eventos,
				acessos,
				new MockPreAnaliseRepository(),
			).execute({ id: documento.id.value }, ctx)

		const antes = await tryCatchAsync(() => obter())
		expect((antes.error as BaseError).code).toBe('ACESSO_AO_DOCUMENTO_EXPIRADO')

		const { solicitacaoId } = await pedirLiberacaoDeAcesso.execute(
			{ negociacaoId, motivo: 'preciso conferir um dado com a Caixa' },
			corretor,
		)
		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute(
			{ id: solicitacaoId },
			admin,
		)

		const depois = await obter()
		expect(depois.id).toBe(documento.id.value)
	})

	/**
	 * Critério da spec `2026-09-23-prazo-de-acesso-editavel-design.md`: a concessão usa o prazo
	 * salvo na G05 no momento em que é dada. Com 10 dias, vale no dia 9 e não no dia 11.
	 */
	it('a concessão expira com o prazo salvo na G05 naquele momento', async () => {
		await truncar(['regra_operacional'])
		await db.insert(regraOperacional).values({ acessoAposFimDias: 10 })
		const negociacaoId = await negociacaoEncerradaHa(90)

		await concessoes.conceder({
			negociacaoId,
			concedidoA: CORRETOR,
			concedidoPor: ADMIN,
			motivo: 'preciso conferir um dado com a Caixa',
		})
		await truncar(['regra_operacional'])

		expect(await acessos.temConcessaoViva(negociacaoId, CORRETOR, new Date(Date.now() + 9 * DIA))).toBe(true)
		expect(await acessos.temConcessaoViva(negociacaoId, CORRETOR, new Date(Date.now() + 11 * DIA))).toBe(
			false,
		)
	})
})
