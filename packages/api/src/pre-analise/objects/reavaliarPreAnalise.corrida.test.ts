import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { ClienteRepository } from '@cliente/repositories'
import { SinalizarDocumentacaoAnexada } from '@conducao/usecases/SinalizarDocumentacaoAnexada'
import { DocumentoRepository } from '@documento/repositories'
import { ConfirmarDocumentoDoOnboarding } from '@documento/usecases/ConfirmarDocumentoDoOnboarding'
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { DesativarUsuario, EscolherCorrespondente } from '@equipe/usecases'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { EstadoJornada } from '@jornada/enums'
import { JornadaRepository } from '@jornada/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { PreAnalise } from '@pre-analise/entities'
import { DrizzlePreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, jornada, negociacao, preAnalise, usuario } from '@shared/db/drizzle/schema'
import { MockDocumentoStorage } from '@shared/storage'
import type { Transaction } from '@shared/types/UnitOfWork'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarDocumento,
	eventosDe,
	OUTRO_CORRETOR,
	semearContaDeAcesso,
} from '@test/support'
import { correspondente, corretor, gerente, prepararFinanciamento } from '@test/support/financiamento'
import { eq } from 'drizzle-orm'

/**
 * Task 106.5, E-9 (C-E4): a reavaliação lê os fatos sem trava, decide e trava a `pre_analise` por último. Os fatos
 * moram em outros agregados (documento, processo, usuário): uma escrita que commita entre a leitura e a trava muda a
 * pré-análise sem mudar a linha que esta reavaliação leu. Por isso ela trava a linha sempre que existe, até no `NADA`,
 * e decide de novo com os fatos relidos depois da trava.
 *
 * Determinístico: a outra escrita roda inteira, numa transação própria, dentro da primeira leitura da pré-análise
 * (`PortaDepoisDaLeitura`), e commita antes de a reavaliação seguir.
 */
class PortaDepoisDaLeitura extends DrizzlePreAnaliseRepository {
	constructor(private readonly noMeio: () => Promise<unknown>) {
		super()
	}
	private passou = false
	override async findDoCliente(clienteId: string, tx?: Transaction) {
		const lida = await super.findDoCliente(clienteId, tx)
		if (!this.passou) {
			this.passou = true
			await this.noMeio()
		}
		return lida
	}
}

const Y = OUTRO_CORRETOR
const Z = CORRESPONDENTE_ID
const X = CORRESPONDENTE_ID

const daPreAnalise = async () => {
	const [linha] = await db.select().from(preAnalise).where(eq(preAnalise.clienteId, CLIENTE_ID))
	return linha
}

describe('reavaliação da pré-análise · corrida no Postgres', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	beforeEach(async () => {
		env = await prepararFinanciamento()
		await semearContaDeAcesso(CORRESPONDENTE_ID)
		await semearContaDeAcesso(ADMIN_ID)
		await db.insert(usuario).values([
			{
				id: CORRESPONDENTE_ID,
				nome: 'Correspondente de Teste',
				email: 'correspondente@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
			},
			{ id: ADMIN_ID, nome: 'Gerente de Teste', email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE },
		])
	})
	afterEach(async () => env.bed.destroy())

	const abrirProcesso = (preAnalises: DrizzlePreAnaliseRepository) =>
		new AbrirProcessoCaixa(
			env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository),
			env.ns,
			env.bed.resolve<AvancarEtapa>(AvancarEtapa),
			env.bed.resolve<DocumentoRepository>(DocumentoRepository),
			env.bed.resolve<JornadaRepository>(JornadaRepository),
			preAnalises,
			env.bed.resolve<UsuarioRepository>(UsuarioRepository),
			env.bed.resolve<ProcessosDoCorrespondente>(ProcessosDoCorrespondente),
		)

	/**
	 * Cenário 1 do P2: o reenvio do cliente (confirmar) reabre a pré-análise encerrada escolhendo Z, enquanto a
	 * sinalização do corretor escolheu Y, inseriu o processo e leu a pré-análise ainda encerrada. Sem a segunda
	 * passada, a sinalização decidia `NADA` sem travar: pré-análise aberta com Z e processo vivo com Y (alcance duplo).
	 */
	it('reenvio confirmado × sinalização no mesmo cliente: a pré-análise reaberta com Z é encerrada pela sinalização', async () => {
		await db.update(negociacao).set({ correspondenteId: null }).where(eq(negociacao.id, env.n.id.value))
		await db.update(cliente).set({ rendaTipo: 'INFORMAL' }).where(eq(cliente.id, CLIENTE_ID))
		for (const tipo of ['RG_CPF', 'COMPROVANTE_RESIDENCIA', 'EXTRATO_BANCARIO'] as const)
			await criarDocumento({
				clienteId: CLIENTE_ID,
				negociacaoId: env.n.id.value,
				tipo,
				situacao: 'AGUARDANDO_REVISAO',
				origem: 'WHATSAPP',
				anexadoPor: CORRETOR_ID,
			})
		await db.insert(jornada).values({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			estado: EstadoJornada.DOCUMENTOS_PENDENTES,
		})
		// a pré-análise encerrou órfã; o reenvio do comprovante está subido e falta confirmar
		const encerrada = PreAnalise.abrir({ clienteId: CLIENTE_ID, correspondenteId: null, agora: new Date() })
		encerrada.encerrar(new Date())
		await new DrizzlePreAnaliseRepository().save(encerrada)
		const reenvio = await criarDocumento({
			clienteId: CLIENTE_ID,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'ENVIANDO',
		})
		const storage = new MockDocumentoStorage()
		storage.enviados.set(`documento/${reenvio.id}`, {
			bytes: new Uint8Array(1000),
			contentType: 'application/pdf',
		})
		// Na escolha da sinalização só Y está disponível; Z volta antes do reenvio, e Y já tem uma pré-análise
		// aberta de outro cliente: o reenvio escolhe Z, e a pré-análise e o processo ficam com pessoas diferentes.
		await db.update(usuario).set({ disponivel: false }).where(eq(usuario.id, Z))
		await new DrizzlePreAnaliseRepository().save(
			PreAnalise.abrir({ clienteId: (await criarCliente()).id, correspondenteId: Y, agora: new Date() }),
		)

		const confirmarOReenvio = async () => {
			await db.update(usuario).set({ disponivel: true }).where(eq(usuario.id, Z))
			await new ConfirmarDocumentoDoOnboarding(
				env.bed.resolve<DocumentoRepository>(DocumentoRepository),
				env.bed.resolve<JornadaRepository>(JornadaRepository),
				storage,
				env.bed.resolve<ClienteRepository>(ClienteRepository),
				new DrizzlePreAnaliseRepository(),
				env.ns,
				env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository),
				env.bed.resolve<UsuarioRepository>(UsuarioRepository),
				env.bed.resolve<ProcessosDoCorrespondente>(ProcessosDoCorrespondente),
			).execute({ id: reenvio.id }, { clienteId: CLIENTE_ID })
		}

		await new SinalizarDocumentacaoAnexada(
			env.ns,
			env.bed.resolve<DocumentoRepository>(DocumentoRepository),
			env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository),
			abrirProcesso(new PortaDepoisDaLeitura(confirmarOReenvio)),
			new EscolherCorrespondente(
				env.bed.resolve<UsuarioRepository>(UsuarioRepository),
				env.bed.resolve<ProcessosDoCorrespondente>(ProcessosDoCorrespondente),
				new DrizzlePreAnaliseRepository(),
			),
			env.bed.resolve<UsuarioRepository>(UsuarioRepository),
			env.bed.resolve<ClienteRepository>(ClienteRepository),
			new DrizzlePreAnaliseRepository(),
		).execute({ id: env.n.id.value }, corretor)

		// o reenvio reabriu com Z
		expect((await eventosDe('confirmar_documento_do_onboarding')).map(e => e.dados.preAnalise)).toEqual([
			{ correspondenteAntes: null, correspondenteDepois: Z },
		])
		// o processo ficou com Y
		const vivo = await env.bed
			.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository)
			.findVivoDaNegociacao(env.n.id.value)
		expect(vivo).not.toBeNull()
		expect((await env.ns.findById(env.n.id.value))?.correspondenteId?.value).toBe(Y)
		// a sinalização encerrou a reabertura, e a trilha diz que Z perdeu o acesso
		const linha = await daPreAnalise()
		expect(linha?.encerradaEm).not.toBeNull()
		expect(linha?.correspondenteId).toBe(Z)
		expect((await eventosDe('sinalizar_documentacao_anexada')).map(e => e.dados.preAnalise)).toEqual([
			{ correspondenteAntes: Z, correspondenteDepois: null },
		])
	})

	/**
	 * Cenário 2 do P2: a abertura do processo lê a pré-análise aberta com X e decide encerrar; a saída de X commita o
	 * orfanar antes da trava. Sem a segunda passada, a linha travada já não era "a mesma" e o encerramento era
	 * abandonado: órfã aberta com o processo vivo.
	 */
	it('abertura do processo × saída do correspondente da pré-análise: encerrada, sem órfã aberta', async () => {
		await criarDocumento({ clienteId: CLIENTE_ID, tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO' })
		await new DrizzlePreAnaliseRepository().save(
			PreAnalise.abrir({ clienteId: CLIENTE_ID, correspondenteId: X, agora: new Date() }),
		)
		const saidaDeX = () =>
			env.bed.resolve<DesativarUsuario>(DesativarUsuario).execute({ id: X, ativo: false }, gerente)

		await abrirProcesso(new PortaDepoisDaLeitura(saidaDeX)).execute(
			{ negociacaoId: env.n.id.value },
			correspondente,
		)

		// a saída commitou no meio e deixou a pré-análise órfã
		expect((await eventosDe('desativar_usuario')).map(e => e.dados.preAnalisesOrfas)).toEqual([[CLIENTE_ID]])
		const linha = await daPreAnalise()
		expect(linha?.encerradaEm).not.toBeNull()
		expect(linha?.correspondenteId).toBeNull()
		expect((await eventosDe('abrir_processo_caixa')).map(e => e.dados.preAnalise)).toEqual([
			{ correspondenteAntes: null, correspondenteDepois: null },
		])
	})
})
