'use client'

import {
	CircleCheck,
	FileSignature,
	Handshake,
	KeyRound,
	Paperclip,
	Send,
	Users,
	Wallet,
	Wrench,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { detalheDoCreditoNaoAprovado } from '@/lib/hub/analiseDeCredito'
import { aAcaoPodeTerAcontecido, chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { avisoDaAcaoDoFinanciamento } from '@/lib/hub/avisosDeSucesso'
import { dadosDoCabecalhoDoCliente } from '@/lib/hub/cabecalhoDoCliente'
import { mensagemDoContrato, mensagemDoErro, mensagemDoErroDoContato } from '@/lib/hub/errosDaNegociacao'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import type { EstadoCivil } from '@/lib/hub/estadoCivil'
import { diaMes, dinheiro, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { type NegociacaoCanceladaLida, textoSemNegociacao } from '@/lib/hub/negociacaoCancelada'
import {
	acaoDeAbrirNegociacao,
	caminhoDoCliente,
	destinoDeRegistrarInteresse,
	detalheDeAbrirNegociacao,
	type InteresseVivoUnico,
	mensagemDeAbrirNegociacao,
	type PedidoDeAbrirDireto,
	textoSemReleitura,
} from '@/lib/hub/negociacaoDoCliente'
import {
	atribuirPreAnalise,
	avisoDeAtribuida,
	correspondenteEscolhido,
	type DesfechoDaAtribuicao,
	mensagemDeAtribuirPreAnalise,
	type PreAnaliseOrfaLida,
} from '@/lib/hub/preAnaliseOrfa'
import { imovelDoCliente } from '@/lib/hub/preferenciaDeAndar'
import { type LeituraParaProximoPasso, proximoPasso } from '@/lib/hub/proximoPasso'
import { useAcao } from '@/lib/hub/useAcao'
import { useAvisar } from '../../AvisoDoHub'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { DocumentosConectada } from '../../corretor/conectadas/DocumentosConectada'
import { NegociacaoDoCorretorConectada } from '../../corretor/conectadas/NegociacaoConectada'
import { NAVBAR_DO_CORRETOR } from '../../corretor/conectadas/navbar'
import { PreAprovacaoConectada } from '../../corretor/conectadas/PreAprovacaoConectada'
import { type DadosDoContato, DialogoDeContato } from '../../DialogoDeContato'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type EtapaCliente, etapaDoCliente, rotuloNoCabecalho } from '../../etapas'
import { LinkDeAcao } from '../../LinkDeAcao'
import { type AbaCliente, Cliente, type ClienteProps } from '../Cliente'
import { DialogoDeAtribuirPreAnalise } from '../DialogoDeAtribuirPreAnalise'
import { NAVBAR_DO_GERENTE } from '../navbar'
import { HistoricoConectada, InteressesDoClienteConectada, VisitasConectada } from './AbasDeLeituraConectadas'
import { NOME_DO_DOCUMENTO } from './documentos'
import { type PassoDaJornada, TITULO_DO_PASSO } from './jornada'

/** O que `GET /hub/admin/clientes/:id` devolve (DetalheDoClienteOutputSchema, na API). */
interface DetalheLido {
	cliente: {
		id: string
		nome: string
		cpf: string
		telefone: string | null
		/** Inteiro, para o WhatsApp; só o corretor da carteira recebe. */
		telefoneParaContato: string | null
		/** O cadastro tem e-mail (nunca o e-mail em si); a API de antes não manda. */
		temEmail?: boolean
		/** `EstadoCivil` declarado no cadastro (task 57); nulo para quem não declarou. */
		estadoCivil: EstadoCivil | null
		/**
		 * "É o primeiro imóvel?" (task 84); nulo para quem não respondeu. Opcional: a API de antes não manda,
		 * e o cabeçalho só não mostra.
		 */
		primeiroImovel?: boolean | null
		desdeEm: Date
		etapa: EtapaCliente
		/**
		 * A negociação não abre: a jornada bloqueada pelo bureau (antes da task 58) ou, desde a frente 4 da task 29, a
		 * pré-aprovação do app pendente.
		 */
		creditoPendente: boolean
		/**
		 * O cliente do app ainda não passou da pré-aprovação (task 29, frente 4, P5): o cabeçalho diz "espera a
		 * pré-aprovação" (y2F4k). Opcional: a API de antes não manda.
		 */
		preAprovacaoPendente?: boolean
	}
	contagem: { interesses: number; documentos: number; visitas: number; historico: number }
	jornada: {
		passo: PassoDaJornada
		estado: 'feito' | 'atual' | 'futuro'
		em: Date | null
		detalhe: string | null
	}[]
	responsaveis: { papel: 'CORRETOR' | 'CORRESPONDENTE'; nome: string }[]
	/** Task 93: sem unidade, só o empreendimento, a preferência de andar e o valor do prédio. */
	unidade: {
		empreendimentoId: string
		empreendimento: string
		preferenciaAndar?: string | null
		bloco: string | null
		numero: string | null
		andar: number | null
		quartos: number | null
		metragem: string | null
		valor: string | null
		estado: string | null
	} | null
	/**
	 * O único interesse vivo do cliente, decidido pela API (task 106.4): com o andar dele, o "Iniciar negociação"
	 * abre a negociação ali mesmo, com o empreendimento e o andar do interesse; sem o andar, leva à B10 com o
	 * empreendimento dele primeiro. A API de antes não manda a chave: some, e o destino é o de antes.
	 */
	interesseVivoUnico?: InteresseVivoUnico | null
	/** A negociação viva do cliente: a B16 do corretor mostra ela nas abas. */
	negociacaoId: string | null
	/** Sem a viva, a cancelada mais recente (task 44); a API de antes não manda. */
	negociacaoCancelada?: NegociacaoCanceladaLida | null
	/** A que conta, com o corretor antigo e fora do alcance de quem lê; a API de antes não manda. */
	negociacaoDeOutroCorretor?: { unidade: string } | null
	/**
	 * A pré-análise órfã, com os correspondentes a quem o Gerente a atribui (task 106.5, E-3b). Sinal de presença: a API
	 * de antes não manda a chave, e sem ela (ou nula) não há painel.
	 */
	preAnaliseOrfa?: PreAnaliseOrfaLida | null
}

/** Como a situação da unidade se lê do ponto de vista deste cliente. */
const SITUACAO_DA_UNIDADE: Record<string, string> = {
	EM_NEGOCIACAO: 'Bloqueada para este cliente',
	RESERVADA: 'Reservada para este cliente',
	VENDIDA: 'Vendida',
	DISPONIVEL: 'Disponível',
	BLOQUEADA: 'Bloqueada pelo Gerente',
}

/**
 * O painel do imóvel do cliente: a unidade da negociação de antes, que continua só para leitura, ou a
 * preferência de andar da nova (task 93), com o valor do empreendimento.
 */
function dadosDoImovel(u: NonNullable<DetalheLido['unidade']>): { rotulo: string; valor: string }[] {
	const dados = [{ rotulo: 'Empreendimento', valor: u.empreendimento }]
	if (u.bloco && u.numero) {
		dados.push({ rotulo: 'Unidade', valor: `${u.bloco} · ${u.numero} · ${u.andar}º andar` })
		if (u.metragem)
			dados.push({ rotulo: 'Metragem', valor: `${Number(u.metragem)} m² · ${u.quartos} quartos` })
	} else {
		dados.push({ rotulo: 'Preferência de andar', valor: imovelDoCliente(u) })
	}
	dados.push({ rotulo: 'Valor', valor: u.valor ? dinheiro(u.valor) : 'Valor a informar' })
	if (u.estado) dados.push({ rotulo: 'Situação', valor: SITUACAO_DA_UNIDADE[u.estado] ?? u.estado })
	return dados
}

/**
 * A04 na visão do Gerente (D05, só leitura) e B16 (corretor, só a carteira dele — a API recorta) ligadas à API. As abas
 * além de "Resumo" não têm desenho nesta task: a tela mostra o resumo.
 */
export function ClienteConectada({
	id,
	iniciais,
	doCorretor = false,
}: {
	id: string
	iniciais: string
	doCorretor?: boolean
}) {
	const [aba, setAba] = useState<AbaCliente>('RESUMO')
	const leitura = useLeitura<DetalheLido>(caminhoDoCliente(id))
	const negociacaoId = doCorretor && leitura.estado === 'pronta' ? leitura.dados.negociacaoId : null
	const negociacao = useLeitura<LeituraParaProximoPasso>(
		negociacaoId ? `/hub/corretor/negociacoes/${negociacaoId}` : null,
	)
	/**
	 * O "Anexar documentos" do próximo passo pediu o modal de anexo; a aba Documentos o abre e avisa
	 * que atendeu. Um contador reabriria o modal toda vez que a aba remontasse.
	 */
	const [pedirAnexo, setPedirAnexo] = useState(false)
	/** O "Declarar renda" do próximo passo: a aba Documentos abre com o diálogo de renda. */
	const [pedirRenda, setPedirRenda] = useState(false)
	const [pedirEstadoCivil, setPedirEstadoCivil] = useState(false)
	/** O "Registrar entrega" do próximo passo pediu o diálogo da entrega, que mora na aba Negociação. */
	const [pedirEntrega, setPedirEntrega] = useState(false)
	const [agindo, setAgindo] = useState(false)
	const agindoAgora = useRef(false)
	const [erroDoPasso, setErroDoPasso] = useState<string | undefined>()
	const avisar = useAvisar()
	const [editandoContato, setEditandoContato] = useState(false)
	const [salvandoContato, setSalvandoContato] = useState(false)
	const [erroDoContato, setErroDoContato] = useState<string | undefined>()
	const salvandoAgora = useRef(false)
	async function salvarContato(dados: DadosDoContato) {
		// a ref trava o segundo clique no mesmo tick, que o estado `salvandoContato` deixava passar
		if (salvandoAgora.current) return
		salvandoAgora.current = true
		setSalvandoContato(true)
		setErroDoContato(undefined)
		try {
			await chamarApi(`/clientes/${id}/contato`, { metodo: 'PATCH', corpo: dados })
		} catch (e) {
			setErroDoContato(mensagemDoErroDoContato(e))
			salvandoAgora.current = false
			setSalvandoContato(false)
			return
		}
		// salvo: relê antes de fechar, para a tela atrás do diálogo já estar com o contato novo; a falha da
		// releitura não desfaz o que a API gravou, então o diálogo fecha do mesmo jeito
		try {
			await recarregar()
		} catch {
			// a tela fica com os dados de antes até o próximo recarregar; o contato já está salvo
		}
		setEditandoContato(false)
		avisar('Contato salvo')
		salvandoAgora.current = false
		setSalvandoContato(false)
	}
	const recarregar = async () => {
		await Promise.all([leitura.recarregar(), negociacao.recarregar()])
	}
	/**
	 * A releitura depois de uma recusa ou da falha depois do commit, conferida (revisão da 106.4): a B16 e, com
	 * negociação, a leitura dela. `relerComResultado` dá `false` para o caminho nulo, então sem negociação só conta
	 * a B16.
	 */
	const recarregarComResultado = async (): Promise<boolean> => {
		const [cliente, negociacaoRelida] = await Promise.all([
			leitura.recarregarComResultado(),
			negociacaoId ? negociacao.recarregarComResultado() : true,
		])
		return cliente && negociacaoRelida
	}
	/**
	 * A releitura depois da recusa ou da falha depois do commit não veio: a tela segue com o dado de antes, e o
	 * botão do card não volta (a ação pode ter sido gravada); o texto manda atualizar a página. Como o diálogo que
	 * fecha mesmo com a releitura caída (`confirmarEncerramento` em `LeadsConectada.tsx`). Sai quando o passo troca.
	 */
	const [semReleitura, setSemReleitura] = useState(false)
	/** A ação do próximo passo, sem diálogo; um 409 quer dizer tela velha, e ela recarrega. */
	async function agir(caminho: string, metodo: 'POST' | 'PATCH' = 'POST') {
		// a ref trava o segundo clique no mesmo tick, que o estado `agindo` deixava passar
		if (agindoAgora.current) return
		agindoAgora.current = true
		setAgindo(true)
		setErroDoPasso(undefined)
		try {
			await chamarApi(caminho, { metodo, corpo: {} })
			// o botão gira até o passo novo estar na tela
			await recarregar()
			const aviso = avisoDaAcaoDoFinanciamento(caminho)
			if (aviso) avisar(aviso)
		} catch (e) {
			// o contrato tem texto próprio para a unidade que mudou (task 101, A13)
			const texto = caminho.endsWith('/contrato-assinado') ? mensagemDoContrato(e) : mensagemDoErro(e)
			if ((e instanceof ErroDaApi && e.status === 409) || aAcaoPodeTerAcontecido(e)) {
				// o botão gira até a releitura voltar; o texto só sai depois dela, com o que ela trouxe
				const relida = await recarregarComResultado()
				setSemReleitura(!relida)
				setErroDoPasso(textoSemReleitura(texto, relida))
			} else {
				setErroDoPasso(texto)
			}
		} finally {
			agindoAgora.current = false
			setAgindo(false)
		}
	}
	/**
	 * 106.4, decisão do P.O. de 22/10: com o único interesse vivo e o andar dele, o "Iniciar negociação" abre a
	 * negociação ali mesmo (`POST /negociacoes/direta`) e leva à B08 dela. A recusa (404/409) e a falha depois
	 * do commit mostram o texto e releem a B16 com o botão girando: a negociação pode ter nascido, e a B16 relida
	 * mostra a etapa nova. Aberta, o botão segue girando até a página trocar, sem mandar outro pedido (como na B10).
	 */
	const abertura = useAcao(mensagemDeAbrirNegociacao)
	const [aberta, setAberta] = useState(false)
	const [relendoDepoisDaRecusa, setRelendoDepoisDaRecusa] = useState(false)
	/** A releitura depois da recusa pode tirar o botão da tela: o foco vai ao título do card, não ao body. */
	const devolverFocoAoPasso = useRef(false)
	const tituloDoPasso = useRef<HTMLHeadingElement>(null)
	async function abrirDireto(pedido: PedidoDeAbrirDireto) {
		if (aberta || relendoDepoisDaRecusa) return
		devolverFocoAoPasso.current = false
		let falha: unknown
		const abriu = await abertura.executar('abrir', async () => {
			try {
				const { id } = await chamarApi<{ id: string }>('/negociacoes/direta', {
					metodo: 'POST',
					corpo: pedido,
				})
				setAberta(true)
				// negociação nova: o destino não tem leitura em cache para ficar velha
				navegar(`/dwhub/negociacoes/${id}`)
			} catch (e) {
				falha = e
				throw e
			}
		})
		if (abriu) return
		const recusa = falha instanceof ErroDaApi && (falha.status === 404 || falha.status === 409)
		if (!recusa && !aAcaoPodeTerAcontecido(falha)) return
		// relida depois do texto: se o passo trocar, o texto sai com ele (o efeito abaixo)
		devolverFocoAoPasso.current = true
		setRelendoDepoisDaRecusa(true)
		const relida = await recarregarComResultado()
		setSemReleitura(!relida)
		setRelendoDepoisDaRecusa(false)
	}
	/**
	 * O passo que o card do corretor mostra: o tipo, ou a leitura da negociação em curso. O texto da recusa do
	 * "Iniciar negociação" é do passo em que ela aconteceu: quando o passo troca, venha a troca de onde vier (a
	 * releitura, as abas, outra leitura), o texto sai.
	 */
	const identidadeDoPasso = !negociacaoId
		? 'ABRIR_NEGOCIACAO'
		: negociacao.estado === 'pronta'
			? proximoPasso(negociacao.dados).tipo
			: `LENDO_${negociacao.estado}`
	const passoVisto = useRef(identidadeDoPasso)
	const { limparErro: limparErroDaAbertura } = abertura
	useEffect(() => {
		if (passoVisto.current === identidadeDoPasso) return
		passoVisto.current = identidadeDoPasso
		limparErroDaAbertura()
		setSemReleitura(false)
		// o card trocado remonta, e o botão que tinha o foco sai da tela
		if (devolverFocoAoPasso.current && document.activeElement === document.body)
			tituloDoPasso.current?.focus({ preventScroll: true })
		if (!identidadeDoPasso.startsWith('LENDO_')) devolverFocoAoPasso.current = false
	}, [identidadeDoPasso, limparErroDaAbertura])
	// sem a releitura, o botão do card sai da tela no mesmo passo: o foco não cai no body (como a
	// `PreAprovacaoConectada`, que devolve o foco à região quando a linha relida perde o botão)
	useEffect(() => {
		if (semReleitura && document.activeElement === document.body)
			tituloDoPasso.current?.focus({ preventScroll: true })
	}, [semReleitura])
	// a releitura depois da recusa ligou a espera da pré-aprovação: o passo é o mesmo, mas o botão sai do card
	const passaAEsperarPreAprovacao =
		leitura.estado === 'pronta' && leitura.dados.cliente.preAprovacaoPendente === true
	/**
	 * O texto da recusa fica durante a espera, mas não depois dela: liberada a pré-aprovação (o Gerente, em outra tela, e a
	 * B16 relida ao voltar o foco), o card volta com o botão ativo, e o "…ainda não saiu…" ficaria embaixo dele. A espera
	 * não entra na identidade do passo: limparia o texto também na entrada dela.
	 */
	const esperavaPreAprovacao = useRef(passaAEsperarPreAprovacao)
	useEffect(() => {
		if (esperavaPreAprovacao.current && !passaAEsperarPreAprovacao) limparErroDaAbertura()
		esperavaPreAprovacao.current = passaAEsperarPreAprovacao
	}, [passaAEsperarPreAprovacao, limparErroDaAbertura])
	useEffect(() => {
		if (passaAEsperarPreAprovacao && devolverFocoAoPasso.current && document.activeElement === document.body)
			tituloDoPasso.current?.focus({ preventScroll: true })
	}, [passaAEsperarPreAprovacao])
	/**
	 * A pré-análise órfã (task 106.5, E-3b): a escolha no painel, a confirmação no diálogo. O PUT relê a B16 antes de o
	 * diálogo fechar (atribuída, o painel some); a recusa terminal e a falha depois do commit relêem, fecham e deixam o
	 * texto sobre a tela; o resto fica no diálogo (`atribuirPreAnalise`).
	 */
	const atribuicao = useAcao(mensagemDeAtribuirPreAnalise)
	const [escolhaDaPreAnalise, setEscolhaDaPreAnalise] = useState<string | null>(null)
	/**
	 * Quem o diálogo aberto vai atribuir, congelado ao abrir: a leitura viva (30 s e foco) relê o detalhe com o diálogo
	 * aberto, e o escolhido que o painel recalcula a cada leitura (desativado, ou um disponível que entra antes por
	 * nome) não pode trocar o título nem o `correspondenteId` do PUT por baixo da pessoa. Se ele saiu, a API recusa
	 * com `CORRESPONDENTE_INVALIDO`.
	 */
	const [confirmandoAtribuicao, setConfirmandoAtribuicao] = useState<{
		/** A pré-análise órfã que o diálogo abriu: o diálogo só vale enquanto a leitura traz esta mesma. */
		preAnaliseId: string
		id: string
		nome: string
		disponivel: boolean
	} | null>(null)
	const [erroDaAtribuicao, setErroDaAtribuicao] = useState<string | undefined>()
	const orfa = !doCorretor && leitura.estado === 'pronta' ? (leitura.dados.preAnaliseOrfa ?? null) : null
	const escolhidoNaOrfa = orfa ? correspondenteEscolhido(orfa.correspondentes, escolhaDaPreAnalise) : null
	const escolhidoLido = orfa?.correspondentes.find(c => c.id === escolhidoNaOrfa)
	/**
	 * A releitura depois do PUT não veio: a lista na tela é a de antes, e o "Atribuir" do painel fica desligado, com o
	 * texto de atualizar a página (como o `semReleitura` do card do passo). Sai quando uma leitura nova chega.
	 */
	const [orfaSemReleitura, setOrfaSemReleitura] = useState(false)
	const dadosLidos = leitura.estado === 'pronta' ? leitura.dados : null
	const { leiturasBemSucedidas } = leitura
	// A leitura que chega com o detalhe igual não troca o objeto (o SWR guarda a referência): a contagem das leituras
	// bem-sucedidas é o gatilho dela, além do objeto novo (o `atualizarCache` do `reler` troca o dado sem contar).
	// biome-ignore lint/correctness/useExhaustiveDependencies: os dois são gatilhos, não valores lidos
	useEffect(() => setOrfaSemReleitura(false), [dadosLidos, leiturasBemSucedidas])
	// O diálogo aberto é desta órfã: se ela some da leitura (outra pessoa atribuiu) ou outra toma o lugar, a escolha
	// congelada morre com ela. Sem isto, a órfã que voltasse reabriria o diálogo sozinho, com o destinatário velho.
	const orfaId = orfa?.id ?? null
	const preAnaliseDoDialogo = confirmandoAtribuicao?.preAnaliseId ?? null
	useEffect(() => {
		if (preAnaliseDoDialogo !== null && preAnaliseDoDialogo !== orfaId) setConfirmandoAtribuicao(null)
	}, [orfaId, preAnaliseDoDialogo])
	async function confirmarAtribuicao() {
		if (!orfa || !confirmandoAtribuicao) return
		const { id: correspondenteId, nome } = confirmandoAtribuicao
		let desfecho: DesfechoDaAtribuicao | undefined
		const concluiu = await atribuicao.executar('atribuir', async () => {
			desfecho = await atribuirPreAnalise(orfa.id, correspondenteId, {
				chamar: (caminho, corpo) => chamarApi(caminho, { metodo: 'PUT', corpo }),
				// a releitura leva a lista de agora, para o aviso da recusa falar dela (vazia: não há o que escolher)
				reler: async () => {
					try {
						const nova = await chamarApi<DetalheLido>(caminhoDoCliente(id))
						await leitura.atualizarCache(() => nova)
						return { preAnaliseOrfa: nova.preAnaliseOrfa ?? null }
					} catch {
						return false
					}
				},
			})
		})
		// o resto (rede, 5xx) fica no diálogo, com o erro do `useAcao`
		if (!concluiu || !desfecho) return
		setConfirmandoAtribuicao(null)
		setOrfaSemReleitura(!desfecho.relida)
		if (desfecho.tipo === 'FECHA') setErroDaAtribuicao(desfecho.texto)
		else avisar(avisoDeAtribuida(nome))
	}
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		// Sem o verde da navbar, como na tela pronta: a ação do cliente fica no card do próximo passo.
		...(doCorretor ? NAVBAR_DO_CORRETOR : NAVBAR_DO_GERENTE),
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A04}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { cliente, contagem, jornada, responsaveis, unidade } = leitura.dados
	const esperaPreAprovacao = cliente.preAprovacaoPendente === true
	const acaoDeAbrir = acaoDeAbrirNegociacao(
		cliente.etapa,
		id,
		cliente.creditoPendente,
		leitura.dados.interesseVivoUnico,
	)
	/** O "Iniciar negociação": abre direto (106.4) ou leva à B10/B07; `undefined` quando não há o que abrir. */
	const iniciarNegociacao = acaoDeAbrir
		? acaoDeAbrir.tipo === 'abrir'
			? () => void abrirDireto(acaoDeAbrir.pedido)
			: () => navegar(acaoDeAbrir.destino)
		: undefined
	/** Só o corretor registra (a API é dele), e só sem negociação viva. */
	const destinoDoInteresse = doCorretor ? destinoDeRegistrarInteresse(cliente.etapa, id) : null
	/** Abre a aba Documentos com o modal de anexo aberto. */
	const anexarDocumentos = () => {
		setAba('DOCUMENTOS')
		setPedirAnexo(true)
	}
	const correspondente = responsaveis.find(r => r.papel === 'CORRESPONDENTE')?.nome
	/**
	 * O card e o botão do próximo passo (teste de 28/09), só do corretor: no lugar do "Quem cuida" e
	 * do "Iniciar negociação". Com negociação, espera a leitura dela; sem, o passo é abrir.
	 */
	const passoDoCorretor = (): ClienteProps['proximoPasso'] => {
		if (!doCorretor) return undefined
		if (negociacaoId && negociacao.estado !== 'pronta')
			return {
				titulo: negociacao.estado === 'erro' ? 'Não foi possível ler a negociação' : 'Lendo a negociação',
				detalhe: negociacao.estado === 'erro' ? 'Recarregue a página.' : '',
				carregando: negociacao.estado === 'carregando',
			}
		const passo = proximoPasso(negociacaoId && negociacao.estado === 'pronta' ? negociacao.dados : null)
		const com = ({ botao, ...base }: Omit<NonNullable<ClienteProps['proximoPasso']>, 'erro'>) => ({
			...base,
			// sem a releitura depois da recusa, o botão não volta: a ação pode ter sido gravada
			...(botao && !semReleitura
				? {
						botao: {
							...botao,
							ocupado: agindo || abertura.ocupada !== null || aberta || relendoDepoisDaRecusa,
						},
					}
				: {}),
			erro: erroDoPasso ?? (abertura.erro && textoSemReleitura(abertura.erro, !semReleitura)),
		})
		// a pré-aprovação do app pendente (y2F4k): o passo é o bloco da revisão, e o lado fica com "Quem cuida". Com a
		// recusa do "Iniciar negociação" cuja releitura ligou a espera, o card fica sem o botão, com o texto (review da #332)
		if (esperaPreAprovacao && !negociacaoId)
			return abertura.erro ? com({ titulo: 'Iniciar a negociação', detalhe: '' }) : undefined
		switch (passo.tipo) {
			case 'ABRIR_NEGOCIACAO':
				return com({
					titulo: 'Iniciar a negociação',
					detalhe: detalheDeAbrirNegociacao(cliente.creditoPendente, acaoDeAbrir),
					...(iniciarNegociacao
						? {
								botao: {
									rotulo: 'Iniciar negociação',
									icone: Handshake,
									variante: 'verde' as const,
									aoClicar: iniciarNegociacao,
								},
							}
						: {}),
				})
			case 'DECLARAR_RENDA':
				return com({
					titulo: 'Declarar a renda',
					detalhe: 'A renda do cliente define os documentos da primeira leva.',
					botao: {
						rotulo: 'Declarar renda',
						icone: Wallet,
						aoClicar: () => {
							setAba('DOCUMENTOS')
							setPedirRenda(true)
						},
					},
				})
			case 'DECLARAR_ESTADO_CIVIL':
				return com({
					titulo: 'Declarar o estado civil',
					detalhe:
						'O envio ao banco espera o estado civil do cliente: ele decide a certidão da segunda leva.',
					botao: {
						rotulo: 'Declarar estado civil',
						icone: Users,
						aoClicar: () => {
							setAba('DOCUMENTOS')
							setPedirEstadoCivil(true)
						},
					},
				})
			case 'ANEXAR_DOCUMENTOS': {
				const faltam = passo.faltam.map(t => NOME_DO_DOCUMENTO[t] ?? t).join(', ')
				return com({
					titulo: passo.simulacaoPronta
						? 'Simulação pronta'
						: passo.segundaLeva
							? 'Anexar a segunda leva'
							: 'Anexar documentos',
					detalhe: passo.simulacaoPronta
						? `A simulação chegou e está na aba Financiamento. Para o cliente aceitar, falta anexar: ${faltam}.`
						: passo.segundaLeva
							? `O envio ao banco espera a segunda leva. Falta anexar: ${faltam}.`
							: `Faltam: ${faltam}.`,
					botao: { rotulo: 'Anexar documentos', icone: Paperclip, aoClicar: anexarDocumentos },
				})
			}
			case 'REANEXAR':
				return com({
					titulo: 'Anexar de novo o documento devolvido',
					detalhe: passo.texto,
					botao: { rotulo: 'Anexar documentos', icone: Paperclip, aoClicar: anexarDocumentos },
				})
			case 'SINALIZAR':
				return com({
					titulo: 'Enviar ao correspondente',
					detalhe: 'Os documentos estão completos. Avise o correspondente para ele começar.',
					botao: {
						rotulo: 'Documentação anexada',
						icone: Send,
						aoClicar: () => agir(`/negociacoes/${negociacaoId}/documentacao-anexada`),
					},
				})
			case 'CORRIGIR':
				return com({
					titulo: 'Corrigir o que o correspondente pediu',
					detalhe: passo.texto,
					botao: {
						rotulo: 'Corrigido',
						icone: Wrench,
						aoClicar: () =>
							agir(`/processos-caixa/${passo.processoId}/retornos/${passo.retornoId}/resolucao`, 'PATCH'),
					},
				})
			case 'ACEITAR_SIMULACAO':
				return com({
					titulo: 'Simulação pronta',
					detalhe: 'Confira a simulação com o cliente e registre o aceite.',
					botao: {
						rotulo: 'Cliente aceitou',
						icone: CircleCheck,
						aoClicar: () => agir(`/processos-caixa/${passo.processoId}/aceite`),
					},
				})
			case 'REGISTRAR_CONTRATO':
				return com({
					titulo: 'Em conformidade',
					detalhe: 'Quando o cliente assinar o contrato, registre aqui.',
					botao: {
						rotulo: 'Contrato assinado',
						icone: FileSignature,
						aoClicar: () => agir(`/processos-caixa/${passo.processoId}/contrato-assinado`),
					},
				})
			case 'REGISTRAR_ENTREGA':
				return com({
					titulo: 'Contrato assinado',
					detalhe: 'Quando entregar as chaves ao cliente, registre a entrega do imóvel.',
					botao: {
						rotulo: 'Registrar entrega',
						icone: KeyRound,
						aoClicar: () => {
							setAba('NEGOCIACAO')
							setPedirEntrega(true)
						},
					},
				})
			case 'ENTREGUE':
				return com({
					titulo: 'Imóvel entregue',
					detalhe: 'A negociação terminou com a entrega do imóvel.',
					botao: { rotulo: 'Ver negociação', icone: Handshake, aoClicar: () => setAba('NEGOCIACAO') },
				})
			case 'CREDITO_NAO_APROVADO': {
				// o resultado da análise (task 65), com a condição; a saída é pela negociação (review da #185)
				return com({
					titulo: 'Crédito não aprovado',
					detalhe: detalheDoCreditoNaoAprovado(passo.resultado, passo.condicao),
					botao: { rotulo: 'Ver negociação', icone: Handshake, aoClicar: () => setAba('NEGOCIACAO') },
				})
			}
			case 'ACOMPANHAR':
				return com({
					titulo: 'Com o correspondente',
					detalhe: correspondente
						? `${correspondente} está cuidando do financiamento.`
						: 'O financiamento está em andamento.',
					botao: { rotulo: 'Ver negociação', icone: Handshake, aoClicar: () => setAba('NEGOCIACAO') },
				})
		}
	}
	// Task 44: a cancelada não é "ainda não tem"; o link vai à B08 (corretor) ou à A06 (Gerente), pela mesma rota
	const cancelada = leitura.dados.negociacaoCancelada
	const semNegociacao = (
		<p className="dwhub-estado">
			{textoSemNegociacao(cancelada, leitura.dados.negociacaoDeOutroCorretor)}
			{cancelada?.id ? (
				<>
					{' '}
					<LinkDeAcao aoClicar={() => navegar(`/dwhub/negociacoes/${cancelada.id}`)}>
						Ver negociação cancelada
					</LinkDeAcao>
				</>
			) : null}
		</p>
	)
	const conteudoDaAba = (): ReactNode => {
		// As abas de leitura, para os dois papéis: a API recorta o corretor pela carteira.
		if (aba === 'INTERESSES') return <InteressesDoClienteConectada clienteId={id} />
		if (aba === 'VISITAS') return <VisitasConectada de="clientes" id={id} />
		if (aba === 'HISTORICO') return <HistoricoConectada de="clientes" id={id} />
		if (doCorretor && aba === 'DOCUMENTOS')
			return (
				<DocumentosConectada
					embutido
					iniciais={iniciais}
					clienteId={id}
					aoMudar={recarregar}
					abrirAnexo={pedirAnexo}
					aoAtenderAnexo={() => setPedirAnexo(false)}
					pedirRenda={pedirRenda}
					aoAtenderRenda={() => setPedirRenda(false)}
					pedirEstadoCivil={pedirEstadoCivil}
					aoAtenderEstadoCivil={() => setPedirEstadoCivil(false)}
				/>
			)
		if (doCorretor && (aba === 'NEGOCIACAO' || aba === 'FINANCIAMENTO'))
			return negociacaoId ? (
				<NegociacaoDoCorretorConectada
					embutido
					soFinanciamento={aba === 'FINANCIAMENTO'}
					iniciais={iniciais}
					id={negociacaoId}
					aoAnexarDocumentos={anexarDocumentos}
					aoMudar={recarregar}
					abrirEntrega={pedirEntrega}
					aoAtenderEntrega={() => setPedirEntrega(false)}
				/>
			) : (
				semNegociacao
			)
		// O Gerente vê as mesmas abas, só leitura (decisão 11 do Hub sem admin): a negociação pela A06 dele.
		if (!doCorretor && aba === 'DOCUMENTOS')
			return <DocumentosConectada embutido somenteLeitura iniciais={iniciais} clienteId={id} />
		if (!doCorretor && (aba === 'NEGOCIACAO' || aba === 'FINANCIAMENTO'))
			return leitura.dados.negociacaoId ? (
				<NegociacaoDoCorretorConectada
					embutido
					somenteLeitura
					soFinanciamento={aba === 'FINANCIAMENTO'}
					iniciais={iniciais}
					id={leitura.dados.negociacaoId}
					// a análise de crédito (task 65) é a escrita do Gerente aqui: o cliente relê a etapa
					aoMudar={recarregar}
				/>
			) : (
				semNegociacao
			)
		return null
	}
	const dados = dadosDoCabecalhoDoCliente(cliente)
	return (
		<>
			<Cliente
				iniciaisUsuario={iniciais}
				doCorretor={doCorretor}
				doGerente={!doCorretor}
				telefoneParaContato={cliente.telefoneParaContato}
				// Quem inicia negociação é o corretor da carteira; o Gerente vê a B16 só leitura. Com negociação
				// viva, não há o que abrir.
				proximoPasso={passoDoCorretor()}
				refDoTituloDoPasso={tituloDoPasso}
				esperaPreAprovacao={esperaPreAprovacao}
				// só o cliente do app que espera a pré-aprovação tem o bloco (em análise ou recusada): o do Hub não lê nada
				preAprovacao={esperaPreAprovacao ? <PreAprovacaoConectada clienteId={id} /> : undefined}
				preAnaliseOrfa={
					orfa
						? {
								correspondentes: orfa.correspondentes,
								escolhido: escolhidoNaOrfa,
								desatualizado: orfaSemReleitura,
								aoEscolher: setEscolhaDaPreAnalise,
								aoAtribuir: () => {
									if (!escolhidoLido) return
									atribuicao.limparErro()
									setErroDaAtribuicao(undefined)
									setConfirmandoAtribuicao({
										preAnaliseId: orfa.id,
										id: escolhidoLido.id,
										nome: escolhidoLido.nome,
										disponivel: escolhidoLido.disponivel,
									})
								},
							}
						: undefined
				}
				aoAbrirNegociacao={doCorretor ? iniciarNegociacao : undefined}
				aoRegistrarInteresse={destinoDoInteresse ? () => navegar(destinoDoInteresse) : undefined}
				aoEditarContato={() => {
					setErroDoContato(undefined)
					setEditandoContato(true)
				}}
				cliente={{
					nome: cliente.nome,
					iniciais: iniciaisDe(cliente.nome),
					dados,
					etapa: rotuloNoCabecalho(cliente.etapa, etapaDoCliente(cliente.etapa)),
				}}
				contagem={{
					INTERESSES: contagem.interesses,
					DOCUMENTOS: contagem.documentos,
					VISITAS: contagem.visitas,
					HISTORICO: contagem.historico,
				}}
				abaAtiva={aba}
				aoTrocarAba={setAba}
				conteudoDaAba={aba === 'RESUMO' ? undefined : conteudoDaAba()}
				jornada={jornada.map(p => ({
					titulo: TITULO_DO_PASSO[p.passo],
					detalhe: [p.em ? diaMes(p.em) : null, p.detalhe].filter(Boolean).join(' · ') || '—',
					estado: p.estado,
				}))}
				responsaveis={responsaveis.map(r => ({
					papel: r.papel === 'CORRETOR' ? 'Corretor' : 'Correspondente',
					nome: r.nome,
					iniciais: iniciaisDe(r.nome),
				}))}
				unidade={
					unidade
						? {
								// Sem negociação, a unidade que a API devolve é a do interesse mais recente, ainda livre.
								...(leitura.dados.negociacaoId ? {} : { titulo: 'Imóvel de interesse' }),
								// A página do empreendimento é do admin de imóveis; o corretor tem a B10.
								href: doCorretor ? '/dwhub/imoveis' : `/dwhub/imoveis/${unidade.empreendimentoId}`,
								dados: dadosDoImovel(unidade),
							}
						: null
				}
			/>
			{editandoContato && (
				<DialogoDeContato
					temEmail={cliente.temEmail ?? false}
					subtitulo={cliente.nome}
					enviando={salvandoContato}
					erro={erroDoContato}
					aoCancelar={() => setEditandoContato(false)}
					aoSalvar={salvarContato}
				/>
			)}
			{confirmandoAtribuicao && orfa ? (
				<DialogoDeAtribuirPreAnalise
					correspondente={confirmandoAtribuicao.nome}
					disponivel={confirmandoAtribuicao.disponivel}
					cliente={cliente.nome}
					enviando={atribuicao.ocupada === 'atribuir'}
					erro={atribuicao.erro}
					aoCancelar={() => setConfirmandoAtribuicao(null)}
					aoConfirmar={() => void confirmarAtribuicao()}
					// atribuída, o painel some com o "Atribuir" que abriu o diálogo: o foco vai à aba ativa
					focoDeRetorno={() =>
						document.querySelector<HTMLElement>('.dwhub-abas-lista [role="tab"][aria-selected="true"]')
					}
				/>
			) : null}
			<ErroFlutuante texto={erroDaAtribuicao} />
		</>
	)
}
