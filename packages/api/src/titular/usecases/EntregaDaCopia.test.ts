import { MockLeadRepository } from '@lead/repositories'
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockConversaRepository } from '@atendimento/repositories'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { EmailProvider, type EnvioDeEmail, MockEmailProvider } from '@shared/email'
import { MockCarimbador } from '@shared/pdf'
import { MockCopiaStorage, MockDocumentoStorage } from '@shared/storage'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { PedidoDoTitular } from '@titular/entities'
import {
	CanalPedido,
	CanalResposta,
	EnvioResposta,
	MeioConfirmacao,
	MotivoRecusa,
	TipoEventoPedido,
	TipoPedido,
} from '@titular/enums'
import { MockMontadorDaCopia, RespostaAoTitular } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import { type DadosDoTitular, LeiturasDaCopia, MockPedidoDoTitularRepository } from '@titular/repositories'
import {
	GerarCopiaDosDados,
	RecusarPedido,
	ReenviarLinkDaCopia,
	ReenviarResposta,
	RegistrarLinkCopiado,
	ResponderPedido,
} from './index'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const DIA_MS = 24 * 60 * 60 * 1000

class LeiturasVazias extends LeiturasDaCopia {
	async dadosDoTitular(): Promise<DadosDoTitular | null> {
		return {
			cadastro: {
				nome: 'Ana',
				cpf: '52998224725',
				email: null,
				telefone: null,
				endereco: null,
				origem: 'APP',
				desde: new Date(),
				renda: null,
				rendaValorCentavos: null,
				estadoCivil: null,
				primeiroImovel: null,
			},
			jornada: [],
			lead: [],
			conversas: [],
			interesses: [],
			visitas: [],
			negociacoes: [],
			financiamento: [],
			followUps: [],
			consultasDeCredito: [],
			documentos: [],
			acessosAosDocumentos: [],
			concessoesDeAcesso: [],
			registroDeAcoes: [],
			aparelhos: [],
			pedidos: [],
			arquivos: [],
		}
	}
}

describe('titular · a cópia chega ao titular', () => {
	let pedidos: MockPedidoDoTitularRepository
	let clientes: MockClienteRepository
	let email: MockEmailProvider
	let copias: MockCopiaStorage
	let montador: MockMontadorDaCopia

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		pedidos = new MockPedidoDoTitularRepository()
		clientes = new MockClienteRepository()
		email = new MockEmailProvider()
		copias = new MockCopiaStorage()
		montador = new MockMontadorDaCopia()
	})

	const resposta = () => new RespostaAoTitular(email)
	const oficina = () =>
		[new LeiturasVazias(), montador, new MockDocumentoStorage(), new MockCarimbador(), copias] as const

	const pedidoDeCopia = async (comEmail: boolean) => {
		const cliente = Cliente.restore({
			id: crypto.randomUUID(),
			cpf: '52998224725',
			nome: 'Ana',
			email: comEmail ? 'ana@dw.com' : null,
			telefone: '83999990000',
			corretorId: null,
		})
		await clientes.save(cliente)
		const pedido = PedidoDoTitular.registrar({
			clienteId: cliente.id.value,
			tipo: TipoPedido.COPIA,
			canal: CanalPedido.EMAIL,
			descricao: 'quero meus dados',
			recebidoEm: new Date(),
			registradoPor: ADMIN_ID,
		})
		pedido.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN_ID)
		pedido.iniciarAnalise(ADMIN_ID)
		await pedidos.save(pedido)
		return pedido.id.value
	}

	const gerar = (id: string) => new GerarCopiaDosDados(pedidos, ...oficina()).execute({ id }, admin)
	const responder = (id: string, canal?: CanalResposta) =>
		new ResponderPedido(
			pedidos,
			clientes,
			resposta(),
			copias,
			new LeiturasVazias(),
			montador,
			new MockDocumentoStorage(),
			new MockCarimbador(),
			new MockConversaRepository(),
			new MockLeadRepository(new MockClienteRepository()),
		).execute({ id, texto: 'Segue a cópia.', canal }, admin)
	const reenviarLink = (id: string) =>
		new ReenviarLinkDaCopia(pedidos, clientes, resposta(), ...oficina()).execute({ id }, admin)
	const copiarLink = (id: string) =>
		new RegistrarLinkCopiado(
			pedidos,
			clientes,
			copias,
			new LeiturasVazias(),
			montador,
			new MockDocumentoStorage(),
			new MockCarimbador(),
		).execute({ id }, admin)

	it('responder sem cópia gerada é recusado', async () => {
		const id = await pedidoDeCopia(true)
		expect((await erroDe(responder(id))).code).toBe('COPIA_NAO_GERADA')
	})

	it('a resposta leva os dois links no e-mail, e o histórico guarda só o texto', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		const saida = await responder(id)

		expect(saida.respostaEmail).toBe(EnvioResposta.ENVIADO)
		const html = email.enviados[0]?.html ?? ''
		expect(html.match(/href="https:\/\/storage\.local\/copias\/copia\//g)).toHaveLength(2)
		expect(html).toContain('>Baixar seus dados (PDF)</a>')
		expect(html).toContain('>Baixar seus documentos (.zip)</a>')
		expect(html).toContain('>Os links valem até ')
		const texto = email.enviados[0]?.texto ?? ''
		expect(
			texto.match(
				/Baixar seus (dados \(PDF\)|documentos \(\.zip\)): https:\/\/storage\.local\/copias\/copia\//g,
			),
		).toHaveLength(2)
		expect(texto).toContain('Os links valem até ')
		const respondido = (await pedidos.eventos(id)).find(e => e.tipo === TipoEventoPedido.RESPONDIDO)
		expect(respondido?.texto).toBe('Segue a cópia.')
		expect(JSON.stringify(await pedidos.eventos(id))).not.toContain('storage.local')
	})

	it('responder com a cópia a menos de 72 h de expirar gera de novo antes: o link não aponta para arquivo apagado', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		const pedido = (await pedidos.findById(id)) as PedidoDoTitular
		const props = pedido.props()
		const antiga = props.copia as NonNullable<typeof props.copia>
		await pedidos.save(
			PedidoDoTitular.restore({ ...props, copia: { ...antiga, expiraEm: new Date(Date.now() + DIA_MS) } }),
		)

		await responder(id)

		const nova = (await pedidos.findById(id))?.copiaViva()
		expect(nova?.chavePdf).not.toBe(antiga.chavePdf)
		expect((nova?.expiraEm.getTime() ?? 0) - Date.now()).toBeGreaterThan(6 * DIA_MS)
		expect(copias.guardadas.has(antiga.chavePdf)).toBe(false)
		expect(email.enviados[0]?.html).toContain(nova?.chavePdf ?? 'sem-chave')
	})

	it('reenviar o link: URLs novas, LINK_REENVIADO, e a resposta continua como estava', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		await responder(id)
		const primeiro = email.enviados[0]?.html

		const saida = await reenviarLink(id)
		expect(saida).toMatchObject({ regerada: false, envio: EnvioResposta.ENVIADO })
		expect(email.enviados).toHaveLength(2)
		expect(email.enviados[1]?.html).not.toBe(primeiro)
		expect((await pedidos.eventos(id)).at(-1)).toMatchObject({
			tipo: TipoEventoPedido.LINK_REENVIADO,
			dados: { envio: 'ENVIADO' },
		})
		const [auditado] = await eventosDe('reenviar_link_da_copia')
		expect(auditado?.dados).toEqual({ regerada: false, envio: 'ENVIADO' })
	})

	/**
	 * Review do Codex no #74: o reenvio que não chega ao titular não pode ficar no histórico como
	 * "link reenviado". Ele é gravado depois do envio, com o resultado.
	 */
	it('reenviar o link com o e-mail fora do ar: o histórico grava o reenvio como falho', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		await responder(id)

		const saida = await new ReenviarLinkDaCopia(
			pedidos,
			clientes,
			new RespostaAoTitular(new EmailQueFalha()),
			...oficina(),
		).execute({ id }, admin)

		expect(saida.envio).toBe(EnvioResposta.FALHOU)
		const reenvios = (await pedidos.eventos(id)).filter(e => e.tipo === TipoEventoPedido.LINK_REENVIADO)
		expect(reenvios.map(e => e.dados)).toEqual([{ envio: 'FALHOU' }])
		const [auditado] = await eventosDe('reenviar_link_da_copia')
		expect(auditado?.dados).toEqual({ regerada: false, envio: 'FALHOU' })
	})

	it('reenviar o link com a assinatura falhando: também fica como falho, e nenhum e-mail sai', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		await responder(id)
		const enviadosAntes = email.enviados.length
		const assinar = copias.urlAssinada.bind(copias)
		copias.urlAssinada = async () => {
			throw new Error('storage fora do ar')
		}

		try {
			const saida = await reenviarLink(id)
			expect(saida.envio).toBe(EnvioResposta.FALHOU)
		} finally {
			copias.urlAssinada = assinar
		}

		expect(email.enviados).toHaveLength(enviadosAntes)
		expect((await pedidos.eventos(id)).at(-1)).toMatchObject({
			tipo: TipoEventoPedido.LINK_REENVIADO,
			dados: { envio: 'FALHOU' },
		})
	})

	it('reenviar com a cópia vencida gera de novo antes de mandar', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		await responder(id)
		const pedido = (await pedidos.findById(id)) as PedidoDoTitular
		const props = pedido.props()
		const copia = props.copia as NonNullable<typeof props.copia>
		await pedidos.save(
			PedidoDoTitular.restore({ ...props, copia: { ...copia, expiraEm: new Date(Date.now() - DIA_MS) } }),
		)

		const saida = await reenviarLink(id)
		expect(saida.regerada).toBe(true)
		expect(saida.expiraEm.getTime()).toBeGreaterThan(Date.now())
		expect(copias.guardadas.has(copia.chavePdf)).toBe(false)
		expect(copias.guardadas.size).toBe(2)
	})

	it('reenviar antes de responder é recusado', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		expect((await erroDe(reenviarLink(id))).code).toBe('PEDIDO_EM_ESTADO_INVALIDO')
	})

	it('copiar o link: só para titular sem e-mail, e o histórico grava o canal, não a URL', async () => {
		const comEmail = await pedidoDeCopia(true)
		await gerar(comEmail)
		expect((await erroDe(copiarLink(comEmail))).code).toBe('TITULAR_TEM_EMAIL')

		const semEmail = await pedidoDeCopia(false)
		await gerar(semEmail)
		const links = await copiarLink(semEmail)
		expect(links.pdf).toContain(`copia/${semEmail}/`)
		expect(links.validoAte.getTime()).toBeGreaterThan(Date.now())

		const ultimo = (await pedidos.eventos(semEmail)).at(-1)
		expect(ultimo).toMatchObject({
			tipo: TipoEventoPedido.LINK_COPIADO,
			dados: { canal: CanalResposta.TELEFONE },
		})
		expect(JSON.stringify(ultimo)).not.toContain('storage.local')

		// Depois de copiar, a resposta sai pelo canal informado, sem e-mail.
		expect((await responder(semEmail, CanalResposta.WHATSAPP)).respostaEmail).toBe(EnvioResposta.SEM_EMAIL)
	})

	const recusar = (id: string, provedor: EmailProvider = email, canal?: CanalResposta) =>
		new RecusarPedido(pedidos, clientes, new RespostaAoTitular(provedor), copias).execute(
			{
				id,
				motivo: MotivoRecusa.OBRIGACAO_LEGAL,
				complemento: 'O contrato exige guardar os documentos.',
				texto: 'Não podemos atender agora.',
				canal,
			},
			admin,
		)

	it('recusar depois de gerar: a recusa sai sem links, e a cópia sai do bucket', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		const saida = await recusar(id)

		expect(saida.respostaEmail).toBe(EnvioResposta.ENVIADO)
		expect(email.enviados[0]?.html).not.toContain('storage.local')
		expect(copias.guardadas.size).toBe(0)
		expect((await pedidos.findById(id))?.copiaViva()).toBeNull()
	})

	it('pedido recusado não assina mais links', async () => {
		const id = await pedidoDeCopia(false)
		await gerar(id)
		await recusar(id, email, CanalResposta.WHATSAPP)
		expect((await erroDe(copiarLink(id))).code).toBe('PEDIDO_EM_ESTADO_INVALIDO')
	})

	it('recusa de pedido de cópia com e-mail que falhou é reenviada, sem links e sem exigir cópia', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		expect((await recusar(id, new EmailQueFalha())).respostaEmail).toBe(EnvioResposta.FALHOU)

		const saida = await new ReenviarResposta(
			pedidos,
			clientes,
			resposta(),
			copias,
			new LeiturasVazias(),
			montador,
			new MockDocumentoStorage(),
			new MockCarimbador(),
		).execute({ id }, admin)
		expect(saida.respostaEmail).toBe(EnvioResposta.ENVIADO)
		expect(email.enviados[0]?.html).not.toContain('storage.local')
	})

	it('recusa sem cópia gerada e com e-mail que falhou também é reenviada', async () => {
		const id = await pedidoDeCopia(true)
		await recusar(id, new EmailQueFalha())
		const saida = await new ReenviarResposta(
			pedidos,
			clientes,
			resposta(),
			copias,
			new LeiturasVazias(),
			montador,
			new MockDocumentoStorage(),
			new MockCarimbador(),
		).execute({ id }, admin)
		expect(saida.respostaEmail).toBe(EnvioResposta.ENVIADO)
	})

	/** Leva a cópia do pedido para ontem: vencida, e a rotina ainda não passou. */
	const vencer = (id: string) => expirarEm(id, new Date(Date.now() - DIA_MS))

	/** Leva a expiração da cópia para `expiraEm`, e devolve a cópia de antes. */
	const expirarEm = async (id: string, expiraEm: Date) => {
		const props = ((await pedidos.findById(id)) as PedidoDoTitular).props()
		const copia = props.copia as NonNullable<typeof props.copia>
		await pedidos.save(PedidoDoTitular.restore({ ...props, copia: { ...copia, expiraEm } }))
		return copia
	}

	const MINUTO_MS = 60 * 1000
	const LINK_INTEIRO_MS = 72 * 60 * MINUTO_MS

	it('reenviar o link com a cópia a 10 min de expirar gera de novo: o link sai com as 72 h', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		await responder(id)
		const antiga = await expirarEm(id, new Date(Date.now() + 10 * MINUTO_MS))

		const saida = await reenviarLink(id)

		expect(saida.regerada).toBe(true)
		const nova = (await pedidos.findById(id))?.copiaViva()
		expect(nova?.chavePdf).not.toBe(antiga.chavePdf)
		expect(copias.guardadas.has(antiga.chavePdf)).toBe(false)
		expect(email.enviados.at(-1)?.html).toContain(nova?.chavePdf ?? 'sem-chave')
	})

	it('copiar o link com a cópia a 10 min de expirar gera de novo: o link vale as 72 h inteiras', async () => {
		const id = await pedidoDeCopia(false)
		await gerar(id)
		const antiga = await expirarEm(id, new Date(Date.now() + 10 * MINUTO_MS))

		const links = await copiarLink(id)

		expect(links.validoAte.getTime() - Date.now()).toBeGreaterThan(LINK_INTEIRO_MS - MINUTO_MS)
		expect(links.pdf).not.toContain(antiga.chavePdf)
		expect(copias.guardadas.has(antiga.chavePdf)).toBe(false)
	})

	/**
	 * A leitura da cópia é o passo longo: aqui ela corrige o e-mail do titular no meio, como uma
	 * correção LGPD concluída enquanto a cópia é gerada de novo.
	 */
	const corrigindoNoMeio = (clienteId: string) =>
		new (class extends LeiturasVazias {
			override async dadosDoTitular(): Promise<DadosDoTitular | null> {
				await clientes.save(
					Cliente.restore({
						id: clienteId,
						cpf: '52998224725',
						nome: 'Ana',
						email: 'ana.nova@dw.com',
						telefone: '83999990000',
						corretorId: null,
					}),
				)
				return super.dadosDoTitular()
			}
		})()

	const clienteDo = async (id: string) =>
		((await pedidos.findById(id)) as PedidoDoTitular).clienteId?.value as string

	it('reenviar a resposta falha de um pedido de cópia vencida gera a cópia de novo e manda os links', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		await new ResponderPedido(
			pedidos,
			clientes,
			new RespostaAoTitular(new EmailQueFalha()),
			copias,
			new LeiturasVazias(),
			montador,
			new MockDocumentoStorage(),
			new MockCarimbador(),
			new MockConversaRepository(),
			new MockLeadRepository(new MockClienteRepository()),
		).execute({ id, texto: 'Segue a cópia.' }, admin)
		await vencer(id)

		const saida = await new ReenviarResposta(
			pedidos,
			clientes,
			resposta(),
			copias,
			corrigindoNoMeio(await clienteDo(id)),
			montador,
			new MockDocumentoStorage(),
			new MockCarimbador(),
		).execute({ id }, admin)

		expect(saida.respostaEmail).toBe(EnvioResposta.ENVIADO)
		const viva = (await pedidos.findById(id))?.copiaViva()
		expect(viva).not.toBeNull()
		expect(email.enviados.at(-1)?.html).toContain(viva?.chavePdf ?? 'sem-chave')
		// O e-mail foi corrigido enquanto a cópia era gerada: os links vão ao endereço novo.
		expect(email.enviados.at(-1)?.para).toBe('ana.nova@dw.com')
	})

	it('reenviar o link com a cópia vencida manda ao e-mail corrigido durante a geração', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		await responder(id)
		await vencer(id)

		await new ReenviarLinkDaCopia(
			pedidos,
			clientes,
			resposta(),
			corrigindoNoMeio(await clienteDo(id)),
			montador,
			new MockDocumentoStorage(),
			new MockCarimbador(),
			copias,
		).execute({ id }, admin)

		expect(email.enviados.at(-1)?.para).toBe('ana.nova@dw.com')
	})

	it('responder com a cópia perto de expirar manda ao e-mail corrigido durante a renovação', async () => {
		const id = await pedidoDeCopia(true)
		await gerar(id)
		const props = ((await pedidos.findById(id)) as PedidoDoTitular).props()
		const copia = props.copia as NonNullable<typeof props.copia>
		await pedidos.save(
			PedidoDoTitular.restore({ ...props, copia: { ...copia, expiraEm: new Date(Date.now() + DIA_MS) } }),
		)

		await new ResponderPedido(
			pedidos,
			clientes,
			resposta(),
			copias,
			corrigindoNoMeio(await clienteDo(id)),
			montador,
			new MockDocumentoStorage(),
			new MockCarimbador(),
			new MockConversaRepository(),
			new MockLeadRepository(new MockClienteRepository()),
		).execute({ id, texto: 'Segue a cópia.' }, admin)

		expect(email.enviados.at(-1)?.para).toBe('ana.nova@dw.com')
	})
})

/** O Resend fora do ar: o `enviar` lança, e a recusa fica `FALHOU` para o reenvio. */
class EmailQueFalha extends EmailProvider {
	async enviar(_envio: EnvioDeEmail): Promise<void> {
		throw new Error('Resend fora do ar')
	}
}
