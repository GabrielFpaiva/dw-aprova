import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import {
	CanalPedido,
	CanalResposta,
	ENVIO_ESQUECIDO_MS,
	EnvioResposta,
	EstadoPedido,
	GUARDA_DA_COPIA_DIAS,
	MeioConfirmacao,
	MotivoRecusa,
	TipoEventoPedido,
	TipoPedido,
} from '@titular/enums'
import { PedidoDoTitular } from './PedidoDoTitular'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const ADMIN = '2a6c9e14-8b3f-4d75-9e02-6c1a8f4d3b59'
const HORA = 60 * 60 * 1000
const DIA = 24 * HORA

const RECEBIDO_EM = new Date('2026-09-10T12:00:00Z')
const AGORA = new Date('2026-09-11T12:00:00Z')
const depois = (ms: number) => new Date(AGORA.getTime() + ms)

const pedido = (tipo = TipoPedido.CORRECAO) =>
	PedidoDoTitular.registrar(
		{
			clienteId: CLIENTE,
			tipo,
			canal: CanalPedido.WHATSAPP,
			descricao: 'quer corrigir o e-mail',
			recebidoEm: RECEBIDO_EM,
			registradoPor: ADMIN,
		},
		AGORA,
	)

const emAnalise = (tipo = TipoPedido.CORRECAO) => {
	const p = pedido(tipo)
	p.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN, AGORA)
	p.iniciarAnalise(ADMIN, AGORA)
	return p
}

const erro = (fn: () => unknown) => (tryCatch(fn).error as BaseError<string> | null)?.code

const tiposDosEventos = (p: PedidoDoTitular) => p.eventosNovos.map(e => e.tipo)

describe('PedidoDoTitular · registro e prazo', () => {
	it('nasce RECEBIDO, vencendo 15 dias corridos depois do recebimento', () => {
		const p = pedido()

		expect(p.estado).toBe(EstadoPedido.RECEBIDO)
		expect(p.venceEm).toEqual(new Date(RECEBIDO_EM.getTime() + 15 * DIA))
		expect(p.meioConfirmacao).toBeNull()
		expect(tiposDosEventos(p)).toEqual([TipoEventoPedido.RECEBIDO])
	})

	it('recusa recebimento no futuro', () => {
		const futuro = () =>
			PedidoDoTitular.registrar(
				{
					clienteId: CLIENTE,
					tipo: TipoPedido.COPIA,
					canal: CanalPedido.EMAIL,
					descricao: 'cópia',
					recebidoEm: depois(HORA),
					registradoPor: ADMIN,
				},
				AGORA,
			)
		expect(erro(futuro)).toBe('RECEBIDO_EM_NO_FUTURO')
	})

	it('recusa descrição vazia', () => {
		const vazia = () =>
			PedidoDoTitular.registrar(
				{
					clienteId: CLIENTE,
					tipo: TipoPedido.COPIA,
					canal: CanalPedido.EMAIL,
					descricao: '  ',
					recebidoEm: RECEBIDO_EM,
					registradoPor: ADMIN,
				},
				AGORA,
			)
		expect(erro(vazia)).toBe('TEXTO_OBRIGATORIO')
	})
})

describe('PedidoDoTitular · identidade e análise', () => {
	it('confirma a identidade só de RECEBIDO, guardando o meio', () => {
		const p = pedido()
		p.confirmarIdentidade(MeioConfirmacao.DOCUMENTO_CONFERIDO, ADMIN, AGORA)

		expect(p.estado).toBe(EstadoPedido.IDENTIDADE_CONFIRMADA)
		expect(p.meioConfirmacao).toBe(MeioConfirmacao.DOCUMENTO_CONFERIDO)
		expect(p.eventosNovos.at(-1)?.dados).toEqual({ meio: MeioConfirmacao.DOCUMENTO_CONFERIDO })
		expect(erro(() => p.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN, AGORA))).toBe(
			'PEDIDO_EM_ESTADO_INVALIDO',
		)
	})

	it('inicia a análise só depois da identidade', () => {
		const p = pedido()
		expect(erro(() => p.iniciarAnalise(ADMIN, AGORA))).toBe('PEDIDO_EM_ESTADO_INVALIDO')

		p.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN, AGORA)
		p.iniciarAnalise(ADMIN, AGORA)
		expect(p.estado).toBe(EstadoPedido.EM_ANALISE)
		expect(tiposDosEventos(p).at(-1)).toBe(TipoEventoPedido.ANALISE_INICIADA)
	})
})

describe('PedidoDoTitular · pausa', () => {
	it('pausa de RECEBIDO, IDENTIDADE_CONFIRMADA e EM_ANALISE, e volta ao mesmo estado', () => {
		for (const preparar of [
			() => pedido(),
			() => {
				const p = pedido()
				p.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN, AGORA)
				return p
			},
			() => emAnalise(),
		]) {
			const p = preparar()
			const antes = p.estado
			p.pausar('mandar foto do documento', ADMIN, AGORA)
			expect(p.estado).toBe(EstadoPedido.AGUARDANDO_TITULAR)
			expect(p.prazoPausado).toBe(true)

			p.retomar(ADMIN, depois(HORA))
			expect(p.estado).toBe(antes)
			expect(p.prazoPausado).toBe(false)
		}
	})

	it('empurra o vencimento exatamente pelo tempo pausado, somando pausas', () => {
		const p = emAnalise()
		const original = p.venceEm.getTime()

		p.pausar('esperando o titular', ADMIN, AGORA)
		p.retomar(ADMIN, depois(3 * DIA + 4 * HORA))
		expect(p.venceEm.getTime()).toBe(original + 3 * DIA + 4 * HORA)

		const segunda = depois(5 * DIA)
		p.pausar('de novo', ADMIN, segunda)
		p.retomar(ADMIN, new Date(segunda.getTime() + 2 * HORA))
		expect(p.venceEm.getTime()).toBe(original + 3 * DIA + 6 * HORA)
	})

	it('não pausa o que já está pausado nem o que terminou, e exige texto', () => {
		const p = emAnalise()
		expect(erro(() => p.pausar(' ', ADMIN, AGORA))).toBe('TEXTO_OBRIGATORIO')
		p.pausar('esperando', ADMIN, AGORA)
		expect(erro(() => p.pausar('outra', ADMIN, AGORA))).toBe('PEDIDO_EM_ESTADO_INVALIDO')

		const respondido = emAnalise()
		respondido.responder('feito', { canal: null }, ADMIN, AGORA)
		expect(erro(() => respondido.pausar('x', ADMIN, AGORA))).toBe('PEDIDO_EM_ESTADO_INVALIDO')
	})

	it('só retoma o que está pausado', () => {
		expect(erro(() => emAnalise().retomar(ADMIN, AGORA))).toBe('PEDIDO_EM_ESTADO_INVALIDO')
	})
})

describe('PedidoDoTitular · recusa', () => {
	it('recusa em análise por qualquer motivo, encerrando', () => {
		const p = emAnalise(TipoPedido.ELIMINACAO)
		p.recusar(
			MotivoRecusa.PROCESSO_NA_CAIXA,
			'processo 2026-0841',
			'Não podemos eliminar agora.',
			{ canal: null },
			ADMIN,
			AGORA,
		)

		expect(p.estado).toBe(EstadoPedido.RECUSADO)
		expect(p.motivoRecusa).toBe(MotivoRecusa.PROCESSO_NA_CAIXA)
		expect(p.encerradoEm).toEqual(AGORA)
		expect(p.respostaEmail).toBe(EnvioResposta.PENDENTE)
		const ultimo = p.eventosNovos.at(-1)
		expect(ultimo?.tipo).toBe(TipoEventoPedido.RECUSADO)
		expect(ultimo?.texto).toBe('Não podemos eliminar agora.')
	})

	it('antes da identidade, só recusa por identidade não confirmada', () => {
		const p = pedido()
		expect(
			erro(() => p.recusar(MotivoRecusa.OBRIGACAO_LEGAL, 'x', 'texto', { canal: null }, ADMIN, AGORA)),
		).toBe('RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO')

		p.recusar(MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA, 'não respondeu', 'texto', { canal: null }, ADMIN, AGORA)
		expect(p.estado).toBe(EstadoPedido.RECUSADO)
	})

	it('da pausa, recusa só por identidade e encerra a pausa sem mexer no vencimento', () => {
		const p = pedido()
		p.pausar('mandar documento', ADMIN, AGORA)
		const vence = p.venceEm.getTime()
		expect(
			erro(() => p.recusar(MotivoRecusa.OBRIGACAO_LEGAL, 'x', 'texto', { canal: null }, ADMIN, AGORA)),
		).toBe('RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO')

		p.recusar(
			MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA,
			'sumiu',
			'texto',
			{ canal: null },
			ADMIN,
			depois(20 * DIA),
		)
		expect(p.estado).toBe(EstadoPedido.RECUSADO)
		expect(p.prazoPausado).toBe(false)
		expect(p.venceEm.getTime()).toBe(vence)
	})

	it('pausado depois da identidade, não recusa da pausa — nem por identidade: retoma antes', () => {
		const p = emAnalise()
		p.pausar('esclarecer o pedido', ADMIN, AGORA)
		expect(
			erro(() => p.recusar(MotivoRecusa.OBRIGACAO_LEGAL, 'x', 'texto', { canal: null }, ADMIN, AGORA)),
		).toBe('PEDIDO_EM_ESTADO_INVALIDO')
		expect(
			erro(() =>
				p.recusar(MotivoRecusa.IDENTIDADE_NAO_CONFIRMADA, 'x', 'texto', { canal: null }, ADMIN, AGORA),
			),
		).toBe('PEDIDO_EM_ESTADO_INVALIDO')

		p.retomar(ADMIN, depois(HORA))
		p.recusar(MotivoRecusa.OBRIGACAO_LEGAL, 'x', 'texto', { canal: null }, ADMIN, depois(HORA))
		expect(p.estado).toBe(EstadoPedido.RECUSADO)
	})
})

describe('PedidoDoTitular · resposta', () => {
	it('responde só em análise, com texto', () => {
		expect(erro(() => pedido().responder('ok', { canal: null }, ADMIN, AGORA))).toBe(
			'PEDIDO_EM_ESTADO_INVALIDO',
		)
		expect(erro(() => emAnalise().responder(' ', { canal: null }, ADMIN, AGORA))).toBe('TEXTO_OBRIGATORIO')

		const p = emAnalise()
		p.responder('Seus dados foram corrigidos.', { canal: null }, ADMIN, AGORA)
		expect(p.estado).toBe(EstadoPedido.RESPONDIDO)
		expect(p.respostaEmail).toBe(EnvioResposta.PENDENTE)
		expect(p.eventosNovos.at(-1)?.texto).toBe('Seus dados foram corrigidos.')
	})

	it('reenvia a resposta que ficou PENDENTE além do limite, mas não a que acabou de sair', () => {
		const p = emAnalise()
		p.responder('feito', { canal: null }, ADMIN, AGORA)

		expect(erro(() => p.registrarReenvio(ADMIN, depois(30 * 1000)))).toBe('REENVIO_SEM_FALHA')
		expect(p.envioEsquecido(depois(ENVIO_ESQUECIDO_MS))).toBe(true)

		p.registrarReenvio(ADMIN, depois(ENVIO_ESQUECIDO_MS))
		expect(p.respostaEmail).toBe(EnvioResposta.PENDENTE)
		expect(tiposDosEventos(p).at(-1)).toBe(TipoEventoPedido.RESPOSTA_REENVIADA)
	})

	it('sem e-mail, registra o canal por onde a resposta saiu', () => {
		const p = emAnalise()
		p.responder('feito', { canal: CanalResposta.WHATSAPP }, ADMIN, AGORA)
		expect(p.respostaEmail).toBe(EnvioResposta.SEM_EMAIL)
		expect(p.respostaCanal).toBe(CanalResposta.WHATSAPP)
	})

	it('registra o envio, e o reenvio só depois de falhar', () => {
		const p = emAnalise()
		p.responder('feito', { canal: null }, ADMIN, AGORA)
		expect(erro(() => p.registrarReenvio(ADMIN, AGORA))).toBe('REENVIO_SEM_FALHA')

		p.registrarEnvio(EnvioResposta.FALHOU)
		expect(p.respostaEmail).toBe(EnvioResposta.FALHOU)

		p.registrarReenvio(ADMIN, AGORA)
		expect(p.respostaEmail).toBe(EnvioResposta.PENDENTE)
		expect(tiposDosEventos(p).at(-1)).toBe(TipoEventoPedido.RESPOSTA_REENVIADA)

		p.registrarEnvio(EnvioResposta.ENVIADO)
		expect(p.respostaEmail).toBe(EnvioResposta.ENVIADO)
	})
})

describe('PedidoDoTitular · correção, aviso e comentário', () => {
	it('registra só os nomes dos campos corrigidos', () => {
		const p = emAnalise()
		p.registrarCorrecao(['email', 'endereco'], ADMIN, AGORA)

		const ultimo = p.eventosNovos.at(-1)
		expect(ultimo?.tipo).toBe(TipoEventoPedido.DADOS_CORRIGIDOS)
		expect(ultimo?.dados).toEqual({ campos: ['email', 'endereco'] })
		expect(ultimo?.texto).toBeNull()
	})

	it('correção só em pedido de correção e em análise', () => {
		expect(erro(() => emAnalise(TipoPedido.COPIA).registrarCorrecao(['nome'], ADMIN, AGORA))).toBe(
			'CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO',
		)
		expect(erro(() => pedido().registrarCorrecao(['nome'], ADMIN, AGORA))).toBe('PEDIDO_EM_ESTADO_INVALIDO')
	})

	it('registra quem foi avisado, com o papel', () => {
		const p = emAnalise()
		const avisados = [{ id: '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71', papel: 'CORRESPONDENTE' }]
		p.registrarAviso(avisados, ADMIN, AGORA)
		expect(p.eventosNovos.at(-1)?.dados).toEqual({ avisados })
	})

	it('sem destinatário não registra aviso nenhum', () => {
		const p = emAnalise()
		const antes = p.eventosNovos.length
		p.registrarAviso([], ADMIN, AGORA)
		expect(p.eventosNovos).toHaveLength(antes)
	})

	it('aceita comentário até em pedido encerrado', () => {
		const p = emAnalise()
		p.responder('feito', { canal: null }, ADMIN, AGORA)
		p.comentar('titular agradeceu', ADMIN, AGORA)
		expect(tiposDosEventos(p).at(-1)).toBe(TipoEventoPedido.COMENTARIO)
	})

	it('esquece os eventos depois de gravados', () => {
		const p = pedido()
		p.marcarEventosGravados()
		expect(p.eventosNovos).toEqual([])
	})
})

describe('PedidoDoTitular · restore', () => {
	it('recusa pausa sem data', () => {
		const p = pedido()
		const restaurar = () =>
			PedidoDoTitular.restore({
				...p.props(),
				estado: EstadoPedido.AGUARDANDO_TITULAR,
				pausadoEm: null,
				estadoAntesDaPausa: EstadoPedido.RECEBIDO,
			})
		expect(erro(restaurar)).toBe('PEDIDO_CORROMPIDO')
	})

	it('recusa análise sem meio de confirmação', () => {
		const restaurar = () => PedidoDoTitular.restore({ ...pedido().props(), estado: EstadoPedido.EM_ANALISE })
		expect(erro(restaurar)).toBe('PEDIDO_CORROMPIDO')
	})

	it('devolve o que recebeu', () => {
		const p = emAnalise()
		expect(PedidoDoTitular.restore(p.props()).props()).toEqual(p.props())
	})
})

describe('PedidoDoTitular · cópia dos dados', () => {
	const gerada = {
		chavePdf: 'copia/p/1.pdf',
		chaveZip: 'copia/p/1.zip',
		secoes: 12,
		arquivos: 3,
		faltaram: 1,
		bytes: 2048,
	}

	it('gera a cópia só em pedido de cópia em análise, guardada por 7 dias', () => {
		expect(erro(() => emAnalise(TipoPedido.CORRECAO).registrarCopia(gerada, ADMIN, AGORA))).toBe(
			'COPIA_EM_PEDIDO_DE_OUTRO_TIPO',
		)
		expect(erro(() => pedido(TipoPedido.COPIA).registrarCopia(gerada, ADMIN, AGORA))).toBe(
			'PEDIDO_EM_ESTADO_INVALIDO',
		)

		const p = emAnalise(TipoPedido.COPIA)
		p.registrarCopia(gerada, ADMIN, AGORA)
		expect(p.copiaViva(AGORA)).toEqual({
			chavePdf: 'copia/p/1.pdf',
			chaveZip: 'copia/p/1.zip',
			geradaEm: AGORA,
			expiraEm: depois(GUARDA_DA_COPIA_DIAS * DIA),
		})
		const evento = p.eventosNovos.at(-1)
		expect(evento?.tipo).toBe(TipoEventoPedido.COPIA_GERADA)
		expect(evento?.dados).toEqual({ secoes: 12, arquivos: 3, faltaram: 1, bytes: 2048 })
		expect(evento?.texto).toBeNull()
	})

	it('a resposta de um pedido de cópia exige a cópia viva', () => {
		const p = emAnalise(TipoPedido.COPIA)
		expect(erro(() => p.responder('segue', { canal: null }, ADMIN, AGORA))).toBe('COPIA_NAO_GERADA')

		p.registrarCopia(gerada, ADMIN, AGORA)
		const vencida = depois(GUARDA_DA_COPIA_DIAS * DIA)
		expect(erro(() => p.responder('segue', { canal: null }, ADMIN, vencida))).toBe('COPIA_EXPIRADA')

		p.responder('segue', { canal: null }, ADMIN, depois(HORA))
		expect(p.estado).toBe(EstadoPedido.RESPONDIDO)
	})

	it('gerar de novo substitui a anterior e devolve as chaves velhas para apagar', () => {
		const p = emAnalise(TipoPedido.COPIA)
		p.registrarCopia(gerada, ADMIN, AGORA)
		const antigas = p.registrarCopia(
			{ ...gerada, chavePdf: 'copia/p/2.pdf', chaveZip: 'copia/p/2.zip' },
			ADMIN,
			depois(HORA),
		)
		expect(antigas).toEqual({ chavePdf: 'copia/p/1.pdf', chaveZip: 'copia/p/1.zip' })
		expect(p.copiaViva(depois(HORA))?.chavePdf).toBe('copia/p/2.pdf')
	})

	it('respondido, gera de novo quando a cópia expirou, e só então', () => {
		const p = emAnalise(TipoPedido.COPIA)
		p.registrarCopia(gerada, ADMIN, AGORA)
		p.responder('segue', { canal: null }, ADMIN, AGORA)
		expect(erro(() => p.registrarCopia(gerada, ADMIN, depois(HORA)))).toBe('PEDIDO_EM_ESTADO_INVALIDO')
		p.registrarCopia(gerada, ADMIN, depois(GUARDA_DA_COPIA_DIAS * DIA))
		expect(p.copiaViva(depois(GUARDA_DA_COPIA_DIAS * DIA))).not.toBeNull()
	})

	it('link reenviado e link copiado entram no histórico sem URL', () => {
		const p = emAnalise(TipoPedido.COPIA)
		p.registrarCopia(gerada, ADMIN, AGORA)
		p.registrarLinkCopiado(ADMIN, AGORA)
		expect(p.eventosNovos.at(-1)).toMatchObject({
			tipo: TipoEventoPedido.LINK_COPIADO,
			texto: null,
			dados: { canal: 'TELEFONE' },
		})
		// O primeiro link vai com a resposta; reenviar antes dela não existe.
		expect(erro(() => p.registrarLinkReenviado(ADMIN, EnvioResposta.ENVIADO, AGORA))).toBe(
			'PEDIDO_EM_ESTADO_INVALIDO',
		)
		p.responder('segue', { canal: CanalResposta.TELEFONE }, ADMIN, AGORA)
		// O reenvio entra no histórico com o que aconteceu com o e-mail (review do Codex no #74).
		p.registrarLinkReenviado(ADMIN, EnvioResposta.ENVIADO, AGORA)
		expect(p.eventosNovos.at(-1)).toMatchObject({
			tipo: TipoEventoPedido.LINK_REENVIADO,
			texto: null,
			dados: { envio: 'ENVIADO' },
		})
		p.registrarLinkReenviado(ADMIN, EnvioResposta.FALHOU, AGORA)
		expect(p.eventosNovos.at(-1)?.dados).toEqual({ envio: 'FALHOU' })
		expect(erro(() => emAnalise(TipoPedido.COPIA).registrarLinkCopiado(ADMIN, AGORA))).toBe(
			'COPIA_NAO_GERADA',
		)
	})

	it('a rotina expira a cópia vencida, sem autor, e ignora a que ainda vale', () => {
		const p = emAnalise(TipoPedido.COPIA)
		p.registrarCopia(gerada, ADMIN, AGORA)
		expect(p.expirarCopia(depois(HORA))).toBeNull()

		const expiradas = p.expirarCopia(depois(GUARDA_DA_COPIA_DIAS * DIA))
		expect(expiradas).toEqual({ chavePdf: 'copia/p/1.pdf', chaveZip: 'copia/p/1.zip' })
		expect(p.copiaViva(depois(GUARDA_DA_COPIA_DIAS * DIA))).toBeNull()
		expect(p.eventosNovos.at(-1)).toMatchObject({ tipo: TipoEventoPedido.COPIA_EXPIRADA, autorId: null })
		expect(PedidoDoTitular.restore(p.props()).props()).toEqual(p.props())
	})

	it('restore recusa cópia em pedido de outro tipo', () => {
		const restaurar = () =>
			PedidoDoTitular.restore({
				...emAnalise(TipoPedido.CORRECAO).props(),
				copia: { chavePdf: 'a', chaveZip: 'b', geradaEm: AGORA, expiraEm: depois(DIA) },
			})
		expect(erro(restaurar)).toBe('PEDIDO_CORROMPIDO')
	})
})

describe('PedidoDoTitular · titular lead da captura (task 75)', () => {
	const LEAD = '7c2e4b18-9a3d-4f65-8b21-3e9d0c7a5f42'
	const doLead = () =>
		PedidoDoTitular.registrar(
			{
				leadId: LEAD,
				tipo: TipoPedido.ELIMINACAO,
				canal: CanalPedido.WHATSAPP,
				descricao: 'quer que apaguem o contato',
				recebidoEm: RECEBIDO_EM,
				registradoPor: ADMIN,
			},
			AGORA,
		)

	it('o lead sem cliente é titular: o pedido aponta para o lead, e não para um cliente', () => {
		const p = doLead()

		expect(p.leadId?.value).toBe(LEAD)
		expect(p.clienteId).toBeNull()
		expect(p.props()).toMatchObject({ leadId: LEAD, clienteId: null })
		expect(PedidoDoTitular.restore(p.props()).props()).toEqual(p.props())
	})

	it('um titular só: nem os dois, nem nenhum', () => {
		const semNinguem = () =>
			PedidoDoTitular.registrar(
				{
					tipo: TipoPedido.COPIA,
					canal: CanalPedido.EMAIL,
					descricao: 'cópia',
					recebidoEm: RECEBIDO_EM,
					registradoPor: ADMIN,
				},
				AGORA,
			)
		const osDois = () =>
			PedidoDoTitular.registrar(
				{
					clienteId: CLIENTE,
					leadId: LEAD,
					tipo: TipoPedido.COPIA,
					canal: CanalPedido.EMAIL,
					descricao: 'cópia',
					recebidoEm: RECEBIDO_EM,
					registradoPor: ADMIN,
				},
				AGORA,
			)
		expect(erro(semNinguem)).toBe('PEDIDO_SEM_TITULAR')
		expect(erro(osDois)).toBe('PEDIDO_SEM_TITULAR')
		expect(erro(() => PedidoDoTitular.restore({ ...doLead().props(), clienteId: CLIENTE }))).toBe(
			'PEDIDO_CORROMPIDO',
		)
		expect(erro(() => PedidoDoTitular.restore({ ...doLead().props(), leadId: null }))).toBe(
			'PEDIDO_CORROMPIDO',
		)
	})

	it('a eliminação respondida responde junto a outra do mesmo lead (D-35, P1 da #421): mesmo texto, eventos próprios', () => {
		const principal = doLead()
		principal.confirmarIdentidade(MeioConfirmacao.DOCUMENTO_CONFERIDO, ADMIN, AGORA)
		principal.iniciarAnalise(ADMIN, AGORA)
		principal.responder('Apagamos.', { canal: CanalResposta.WHATSAPP }, ADMIN, AGORA)
		const junto = { id: principal.id.value, meio: MeioConfirmacao.DOCUMENTO_CONFERIDO }

		// a outra ainda sem identidade: a do principal vale, porque é a mesma pessoa
		const recebida = doLead()
		recebida.marcarEventosGravados()
		recebida.responderJunto('Apagamos.', { canal: CanalResposta.WHATSAPP }, junto, ADMIN, AGORA)
		expect(recebida.estado).toBe(EstadoPedido.RESPONDIDO)
		expect(recebida.respostaEmail).toBe(EnvioResposta.SEM_EMAIL)
		expect(recebida.props().meioConfirmacao).toBe(MeioConfirmacao.DOCUMENTO_CONFERIDO)
		expect(recebida.eventosNovos.map(e => [e.tipo, e.texto, e.dados])).toEqual([
			[
				TipoEventoPedido.IDENTIDADE_CONFIRMADA,
				null,
				{ meio: MeioConfirmacao.DOCUMENTO_CONFERIDO, junto: junto.id },
			],
			[TipoEventoPedido.RESPONDIDO, 'Apagamos.', { junto: junto.id }],
		])
		expect(PedidoDoTitular.restore(recebida.props()).props()).toEqual(recebida.props())

		// a pausada sai da pausa encerrada, com a identidade que já tinha
		const pausada = doLead()
		pausada.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN, AGORA)
		pausada.pausar('esperando o documento', ADMIN, AGORA)
		pausada.marcarEventosGravados()
		pausada.responderJunto('Apagamos.', { canal: CanalResposta.WHATSAPP }, junto, ADMIN, AGORA)
		expect(pausada.estado).toBe(EstadoPedido.RESPONDIDO)
		expect(pausada.props()).toMatchObject({
			pausadoEm: null,
			meioConfirmacao: MeioConfirmacao.CONTATO_CADASTRADO,
		})
		expect(tiposDosEventos(pausada)).toEqual([TipoEventoPedido.RESPONDIDO])
		expect(PedidoDoTitular.restore(pausada.props()).props()).toEqual(pausada.props())

		// só eliminação aberta entra junto
		expect(erro(() => pedido().responderJunto('x', { canal: null }, junto, ADMIN, AGORA))).toBe(
			'PEDIDO_EM_ESTADO_INVALIDO',
		)
		expect(erro(() => principal.responderJunto('x', { canal: null }, junto, ADMIN, AGORA))).toBe(
			'PEDIDO_EM_ESTADO_INVALIDO',
		)
	})

	it('o titular apagado (D-35): só o pedido encerrado fica sem titular, e quem pede o titular ouve TITULAR_APAGADO', () => {
		const respondido = emAnalise()
		respondido.responder('feito', { canal: null }, ADMIN, AGORA)
		const semTitular = { clienteId: null, leadId: null, titularApagadoEm: AGORA }

		const apagado = PedidoDoTitular.restore({ ...respondido.props(), ...semTitular })
		expect(apagado.titularApagadoEm).toEqual(AGORA)
		expect(apagado.clienteId).toBeNull()
		expect(erro(() => apagado.titular)).toBe('TITULAR_APAGADO')
		expect(PedidoDoTitular.restore(apagado.props()).props()).toEqual(apagado.props())

		// o aberto ainda vai ser respondido a alguém; com titular, a data não cabe; sem os dois, falta a data
		expect(erro(() => PedidoDoTitular.restore({ ...emAnalise().props(), ...semTitular }))).toBe(
			'PEDIDO_CORROMPIDO',
		)
		expect(erro(() => PedidoDoTitular.restore({ ...respondido.props(), titularApagadoEm: AGORA }))).toBe(
			'PEDIDO_CORROMPIDO',
		)
		expect(erro(() => PedidoDoTitular.restore({ ...respondido.props(), clienteId: null }))).toBe(
			'PEDIDO_CORROMPIDO',
		)
		expect(respondido.titularApagadoEm).toBeNull()
	})

	it('o lead vinculado ao cliente leva o pedido: o titular passa a ser o cliente, sem evento no histórico', () => {
		const p = doLead()
		p.marcarEventosGravados()

		p.passarAoCliente(CLIENTE)

		expect(p.clienteId?.value).toBe(CLIENTE)
		expect(p.leadId).toBeNull()
		expect(p.eventosNovos).toEqual([])
		expect(erro(() => p.passarAoCliente(CLIENTE))).toBe('PEDIDO_SEM_TITULAR')
	})
})
