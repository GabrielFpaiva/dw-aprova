import { MockLeadRepository } from '@lead/repositories'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockConversaRepository } from '@atendimento/repositories'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { EmailProvider, type EnvioDeEmail, LOGO_DO_EMAIL, MockEmailProvider } from '@shared/email'
import { MockCarimbador } from '@shared/pdf'
import { MockCopiaStorage, MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import { PedidoDoTitular } from '@titular/entities'
import {
	CanalPedido,
	CanalResposta,
	EnvioResposta,
	EstadoPedido,
	MeioConfirmacao,
	MotivoRecusa,
	TipoEventoPedido,
	TipoPedido,
} from '@titular/enums'
import { MockMontadorDaCopia, RESPOSTA_COMPARTILHAMENTO, RespostaAoTitular } from '@titular/objects'
import { LeiturasDaCopia, MockPedidoDoTitularRepository } from '@titular/repositories'
import { RecusarPedido, ReenviarResposta, ResponderPedido } from './index'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const codigo = (erro: unknown) => (erro as BaseError<string>).code

/** Estes pedidos não são de cópia: a leitura da cópia nunca é chamada. */
class SemLeituras extends LeiturasDaCopia {
	async dadosDoTitular() {
		return null
	}
}

/** O Resend fora do ar: o `enviar` lança, e a resposta tem de continuar gravada. */
class EmailQueFalha extends EmailProvider {
	tentativas = 0
	async enviar(_envio: EnvioDeEmail): Promise<void> {
		this.tentativas += 1
		throw new Error('Resend fora do ar')
	}
}

describe('titular · resposta ao titular', () => {
	let pedidos: MockPedidoDoTitularRepository
	let clientes: MockClienteRepository
	let email: MockEmailProvider

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		pedidos = new MockPedidoDoTitularRepository()
		clientes = new MockClienteRepository()
		email = new MockEmailProvider()
	})

	const titular = async (comEmail: boolean) => {
		const cliente = Cliente.restore({
			id: crypto.randomUUID(),
			cpf: '52998224725',
			nome: 'Ana Paula',
			email: comEmail ? 'ana@dw.com' : null,
			telefone: '83999990000',
			corretorId: null,
		})
		await clientes.save(cliente)
		return cliente.id.value
	}

	const emAnalise = async (clienteId: string, tipo = TipoPedido.COMPARTILHAMENTO) => {
		const pedido = PedidoDoTitular.registrar({
			clienteId,
			tipo,
			canal: CanalPedido.WHATSAPP,
			descricao: 'com quem vocês compartilham meus dados?',
			recebidoEm: new Date(),
			registradoPor: ADMIN_ID,
		})
		pedido.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN_ID)
		pedido.iniciarAnalise(ADMIN_ID)
		await pedidos.save(pedido)
		return pedido.id.value
	}

	const responder = (
		id: string,
		provedor: EmailProvider = email,
		canal?: CanalResposta,
		texto = 'Compartilhamos com a Caixa.\n\nMais ninguém.',
	) =>
		new ResponderPedido(
			pedidos,
			clientes,
			new RespostaAoTitular(provedor),
			new MockCopiaStorage(),
			new SemLeituras(),
			new MockMontadorDaCopia(),
			new MockDocumentoStorage(),
			new MockCarimbador(),
			new MockConversaRepository(),
			new MockLeadRepository(new MockClienteRepository()),
		).execute({ id, texto, canal }, admin)

	it('manda a resposta ao e-mail do titular e anexa o texto ao pedido', async () => {
		const id = await emAnalise(await titular(true))
		const saida = await responder(id)

		expect(saida).toEqual({ estado: EstadoPedido.RESPONDIDO, respostaEmail: EnvioResposta.ENVIADO })
		expect(email.enviados).toHaveLength(1)
		expect(email.enviados[0]?.para).toBe('ana@dw.com')
		const [enviado] = email.enviados
		expect(enviado?.assunto).toBe('Resposta ao seu pedido sobre dados pessoais — DW Imóveis')
		expect(enviado?.html).toContain(LOGO_DO_EMAIL)
		expect(enviado?.html).toContain('>Compartilhamos com a Caixa.</p>')
		expect(enviado?.html).toContain('>Mais ninguém.</p>')
		expect(enviado?.texto).toContain('Compartilhamos com a Caixa.\n\nMais ninguém.')
		expect((await pedidos.findById(id))?.respostaEmail).toBe(EnvioResposta.ENVIADO)

		const eventos = await pedidos.eventos(id)
		expect(eventos.at(-1)?.texto).toBe('Compartilhamos com a Caixa.\n\nMais ninguém.')
		const [auditado] = await eventosDe('responder_pedido_titular')
		expect(auditado?.dados).toEqual({ tipo: TipoPedido.COMPARTILHAMENTO, email: EnvioResposta.PENDENTE })
	})

	it('o texto da resposta entra escapado, e a quebra de linha vira outro parágrafo', async () => {
		const id = await emAnalise(await titular(true))

		await responder(id, email, undefined, '<script>alert(1)</script>\nSegunda linha & "aspas".')

		const [enviado] = email.enviados
		expect(enviado?.html).not.toContain('<script>')
		expect(enviado?.html).toContain('>&lt;script&gt;alert(1)&lt;/script&gt;</p>')
		expect(enviado?.html).toContain('>Segunda linha &amp; &quot;aspas&quot;.</p>')
		expect(enviado?.texto).toContain('<script>alert(1)</script>\n\nSegunda linha & "aspas".')
	})

	it('envio que falha não desfaz a resposta: fica FALHOU', async () => {
		const id = await emAnalise(await titular(true))
		const saida = await responder(id, new EmailQueFalha())

		expect(saida).toEqual({ estado: EstadoPedido.RESPONDIDO, respostaEmail: EnvioResposta.FALHOU })
		expect((await pedidos.findById(id))?.estado).toBe(EstadoPedido.RESPONDIDO)
	})

	it('titular sem e-mail exige o canal da entrega', async () => {
		const id = await emAnalise(await titular(false))

		const { error } = await tryCatchAsync(() => responder(id))
		expect(codigo(error)).toBe('RESPOSTA_SEM_CANAL')

		const saida = await responder(id, email, CanalResposta.WHATSAPP)
		expect(saida.respostaEmail).toBe(EnvioResposta.SEM_EMAIL)
		expect(email.enviados).toEqual([])
		expect((await pedidos.findById(id))?.respostaCanal).toBe(CanalResposta.WHATSAPP)
	})

	/**
	 * Decisão 12 de 29/09: a sugestão traz "[nome do banco]" no lugar do banco, e enviar com o marcador
	 * mandaria ao titular uma resposta que não diz com quem os dados foram (LGPD, art. 18, VII).
	 */
	it('recusa enviar a sugestão sem o nome do banco, e nada sai nem muda', async () => {
		const id = await emAnalise(await titular(true))

		const { error } = await tryCatchAsync(() => responder(id, email, undefined, RESPOSTA_COMPARTILHAMENTO))
		expect(codigo(error)).toBe('RESPOSTA_SEM_NOME_DO_BANCO')
		expect(email.enviados).toEqual([])
		expect((await pedidos.findById(id))?.estado).toBe(EstadoPedido.EM_ANALISE)

		const nomeada = RESPOSTA_COMPARTILHAMENTO.replace('[nome do banco]', 'o Banco do Brasil')
		const saida = await responder(id, email, undefined, nomeada)
		expect(saida.estado).toBe(EstadoPedido.RESPONDIDO)
		expect(email.enviados[0]?.html).toContain('o Banco do Brasil')
	})

	it('a recusa leva o motivo por extenso e o complemento', async () => {
		const id = await emAnalise(await titular(true), TipoPedido.ELIMINACAO)
		const saida = await new RecusarPedido(
			pedidos,
			clientes,
			new RespostaAoTitular(email),
			new MockCopiaStorage(),
		).execute(
			{
				id,
				motivo: MotivoRecusa.PROCESSO_NA_CAIXA,
				complemento: 'O processo 2026-0841 está em análise.',
				texto: 'Não podemos eliminar seus documentos agora.',
			},
			admin,
		)

		expect(saida.estado).toBe(EstadoPedido.RECUSADO)
		const [enviado] = email.enviados
		expect(enviado?.html).toContain('>Não podemos eliminar seus documentos agora.</p>')
		expect(enviado?.html).toContain(
			'>Há um processo de financiamento em análise que depende destes dados. O processo 2026-0841 está em análise.</p>',
		)
		expect(enviado?.texto).toContain(
			'Não podemos eliminar seus documentos agora.\n\nHá um processo de financiamento em análise que depende destes dados. O processo 2026-0841 está em análise.',
		)
		const [auditado] = await eventosDe('recusar_pedido_titular')
		expect(auditado?.dados).toEqual({
			tipo: TipoPedido.ELIMINACAO,
			motivo: MotivoRecusa.PROCESSO_NA_CAIXA,
			email: EnvioResposta.PENDENTE,
		})
	})

	it('reenvia o mesmo texto só depois de falhar', async () => {
		const id = await emAnalise(await titular(true))
		const reenviar = () =>
			new ReenviarResposta(
				pedidos,
				clientes,
				new RespostaAoTitular(email),
				new MockCopiaStorage(),
				new SemLeituras(),
				new MockMontadorDaCopia(),
				new MockDocumentoStorage(),
				new MockCarimbador(),
			).execute({ id }, admin)

		await responder(id, new EmailQueFalha())
		const saida = await reenviar()

		expect(saida.respostaEmail).toBe(EnvioResposta.ENVIADO)
		expect(email.enviados[0]?.html).toContain('>Compartilhamos com a Caixa.</p>')
		expect(email.enviados[0]?.texto).toContain('Compartilhamos com a Caixa.\n\nMais ninguém.')
		expect((await pedidos.eventos(id)).at(-1)?.tipo).toBe(TipoEventoPedido.RESPOSTA_REENVIADA)

		const { error } = await tryCatchAsync(reenviar)
		expect(codigo(error)).toBe('REENVIO_SEM_FALHA')
	})
	/**
	 * Review do Codex no #74: o reenvio de uma resposta que o provedor aceitou tarde não pode chegar
	 * em dobro. A resposta e o reenvio dela são o mesmo envio lógico: a mesma chave de idempotência.
	 */
	it('o reenvio da mesma resposta usa a mesma chave de idempotência da primeira tentativa', async () => {
		const id = await emAnalise(await titular(true))
		const provedor = new EmailQueFalhaUmaVez()

		await responder(id, provedor)
		await new ReenviarResposta(
			pedidos,
			clientes,
			new RespostaAoTitular(provedor),
			new MockCopiaStorage(),
			new SemLeituras(),
			new MockMontadorDaCopia(),
			new MockDocumentoStorage(),
			new MockCarimbador(),
		).execute({ id }, admin)

		const [primeira, reenvio] = provedor.tentativas
		expect(primeira?.idempotencia).toStartWith(`titular/${id}/resposta/`)
		expect(reenvio?.idempotencia).toBe(primeira?.idempotencia)
		// A chave não carrega dado pessoal: só o pedido e um resumo do conteúdo.
		expect(primeira?.idempotencia).not.toContain('ana@dw.com')
	})
})

describe('titular · o envio da resposta não fica correndo solto', () => {
	it('esgotado o tempo, a requisição ao provedor é cancelada, e o resultado é FALHOU', async () => {
		const lento = new EmailQueSoTerminaCancelado()
		const resposta = new RespostaAoTitular(lento)
		resposta.limiteDoEnvioMs = 20

		const resultado = await resposta.enviar({
			para: 'ana@dw.com',
			texto: 'Oi.',
			idDoEnvio: 'titular/p1/resposta',
		})

		expect(resultado).toBe(EnvioResposta.FALHOU)
		expect(lento.sinal?.aborted).toBe(true)
	})

	it('o mesmo conteúdo leva a mesma chave; outro destinatário ou outros links, outra chave', async () => {
		const email = new MockEmailProvider()
		const resposta = new RespostaAoTitular(email)
		const base = { para: 'ana@dw.com', texto: 'Oi.', idDoEnvio: 'titular/p1/resposta' }
		const links = { pdf: 'https://x/a', zip: 'https://x/b', validoAte: new Date('2026-09-27T12:00:00Z') }

		await resposta.enviar(base)
		await resposta.enviar(base)
		await resposta.enviar({ ...base, para: 'ana.nova@dw.com' })
		await resposta.enviar({ ...base, links })

		const [um, dois, outroEmail, comLinks] = email.enviados.map(e => e.idempotencia)
		expect(dois).toBe(um)
		// Com a mesma chave e outro conteúdo, o Resend recusaria com 409: aqui a chave muda junto.
		expect(outroEmail).not.toBe(um)
		expect(comLinks).not.toBe(um)
	})
})

/** Falha na primeira tentativa e entrega nas seguintes; guarda o que recebeu em cada uma. */
class EmailQueFalhaUmaVez extends MockEmailProvider {
	readonly tentativas: EnvioDeEmail[] = []
	override async enviar(envio: EnvioDeEmail): Promise<void> {
		this.tentativas.push(envio)
		if (this.tentativas.length === 1) throw new Error('Resend fora do ar')
		return super.enviar(envio)
	}
}

/** Um provedor que não responde: a requisição só termina quando é cancelada. */
class EmailQueSoTerminaCancelado extends EmailProvider {
	sinal: AbortSignal | undefined
	async enviar(envio: EnvioDeEmail): Promise<void> {
		this.sinal = envio.sinal
		await new Promise<never>((_, rejeitar) => {
			envio.sinal?.addEventListener('abort', () => rejeitar(new Error('cancelado')))
		})
	}
}
