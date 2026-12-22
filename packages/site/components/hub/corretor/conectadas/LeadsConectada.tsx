'use client'

import { useCallback, useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { avisoDoSucesso } from '@/lib/hub/avisoDoSucesso'
import { mascararCpf, mascararTelefone } from '@/lib/hub/cadastroDeCliente'
import { rotuloDaOrigem } from '@/lib/hub/cadastroDeLead'
import {
	enviadosNoPrazo,
	mensagemDaResposta,
	prazoRestante,
	respostaEncerraOEnvio,
	textoDoEnvioEncerrado,
} from '@/lib/hub/envioDoLead'
import {
	encerramentoFechaODialogo,
	liberacaoComLinhaVelha,
	mensagemDaLiberacao,
	mensagemDoContato,
	mensagemDoEncerramentoDoLead,
} from '@/lib/hub/errosDoLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { type ConsultaDaUrl, caminhoComFiltros, lerFiltro, lerId } from '@/lib/hub/filtrosNaUrl'
import { contagemDoPrazo } from '@/lib/hub/folhaDoEnvio'
import { dataHora, duracaoDesde } from '@/lib/hub/formatar'
import { lerOrdemDosLeads, ordemNaUrl } from '@/lib/hub/ordemDosLeads'
import { lerPagina, type PaginaDaLista } from '@/lib/hub/paginacao'
import { useAcao } from '@/lib/hub/useAcao'
import { useAgoraDoServidor } from '@/lib/hub/useAgora'
import { useBuscaNaUrl, useFiltrosNaUrl, usePaginaNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import {
	avisoDoVinculo,
	caminhoDoVinculo,
	corpoDoVinculo,
	erroDoCpfDoVinculo,
	mensagemDoVinculo,
	podeInformarCpf,
	vinculoComLinhaVelha,
} from '@/lib/hub/vinculoDoLead'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import type { AbaDeLeads, EstadoDoLead, LeadDoCorretor } from '../Leads'
import { LeadsDoCorretor } from '../Leads'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './navbar'
import { useFolhaDoEnvio } from './useFolhaDoEnvio'
import { useNovoLead } from './useNovoLead'

/** O que `GET /hub/corretor/leads` devolve (LeadsDoCorretorOutputSchema, na API). */
interface LeadsLidos {
	contagem: Record<AbaDeLeads, number>
	pagina?: PaginaDaLista
	/** A ordem aplicada (botão de 17/11); a API de antes não manda, e a tela não oferece o botão. */
	ordem?: string | null
	leads: {
		id: string
		/** Nulo no lead da captura de que ele é responsável (task 63). */
		clienteId: string | null
		cliente: string
		/** Vazio no lead da captura (task 63; nulo na API até o review da #189). */
		cpf: string | null
		/** O WhatsApp do lead da captura (task 63); a API de antes não manda. */
		telefone?: string | null
		motivoDoBloqueio: string | null
		esperandoDesdeEm: Date
		estado: EstadoDoLead
		podeLiberar: boolean
		/** Pode sair da fila como Sem possibilidade (task 101); a API de antes não manda. */
		podeEncerrar?: boolean
		proximoContato: EstadoDoLead | null
		/** O que o "Novo lead" guardou (`OrigemDoLead` e o texto livre); o lead do app não tem. */
		origem: string | null
		observacao: string | null
	}[]
	/** O relógio da leitura (review da #189): o prazo dos envios conta dele; a API de antes não manda. */
	agora?: string | Date
	/** Os envios do Gerente esperando o aceite (task 63); a API de antes não manda. */
	enviados?: {
		envioId: string
		leadId: string
		cliente: string
		origem: string | null
		enviadoPor: string
		expiraEm: string | Date
		/** O que a pessoa procura e o anúncio (task 130.7); a API de antes não manda. */
		procura?: string | null
		anuncio?: string | null
	}[]
}

/**
 * O rótulo do botão de contato diz para onde o lead vai (alterações de 06/10): a API avança um estado
 * por vez, e um "Registrar" solto não dizia qual. Reabrir é o que o corretor faz com o que ele mesmo encerrou.
 */
const ROTULO_DO_PROXIMO: Partial<Record<EstadoDoLead, string>> = {
	CONTATO_PENDENTE: 'Marcar contato pendente',
	CONTATO_REALIZADO: 'Marcar contato realizado',
	EM_AVALIACAO: 'Enviar para avaliação',
}

export const rotuloDoContato = (estado: EstadoDoLead, proximo: EstadoDoLead | null) =>
	proximo === null
		? null
		: estado === 'SEM_POSSIBILIDADE'
			? 'Reabrir'
			: (ROTULO_DO_PROXIMO[proximo] ?? 'Registrar contato')

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const ESTADOS: readonly EstadoDoLead[] = [
	'NOVO',
	'CONTATO_PENDENTE',
	'CONTATO_REALIZADO',
	'EM_AVALIACAO',
	'RECUPERADO',
	'SEM_POSSIBILIDADE',
]

/**
 * Confirmar a B03. Liberou: relê a fila e só então fecha (fechado antes, o lead liberado ficava na lista
 * por um instante). Recusa de linha velha ou falha depois do commit (`NADA_A_LIBERAR`, `AUDITORIA_NAO_REGISTRADA` e as outras de `liberacaoComLinhaVelha`):
 * relê, fecha e deixa o erro sobre a lista relida — o diálogo aberto dizia "Atualize a página" com o
 * Liberar ainda habilitado (re-review da #183). O resto se corrige no diálogo e fica nele.
 */
export async function confirmarLiberacao(passos: {
	liberar: () => Promise<unknown>
	reler: () => Promise<unknown>
	fechar: () => void
	errarNoDialogo: (texto: string) => void
	errarNaTela: (texto: string) => void
}): Promise<void> {
	try {
		await passos.liberar()
	} catch (falha) {
		const texto = mensagemDaLiberacao(falha)
		if (!liberacaoComLinhaVelha(falha)) return passos.errarNoDialogo(texto)
		await passos.reler()
		passos.fechar()
		return passos.errarNaTela(texto)
	}
	await passos.reler()
	passos.fechar()
}

export const JA_NA_SUA_FILA = 'Este lead já está na sua fila.'
/** Sem saber se foi ele quem aceitou (o aviso não traz o nome, e a conferência pode falhar), não diz para onde o lead foi. */
export const AVISO_VELHO = 'Este envio não está mais aberto. Se você já aceitou, o lead está na sua fila.'

/**
 * O que dizer do envio que acabou sem resposta desta tela (task 130.7). O lead pode já ser dele: aceito em outro
 * aparelho, ou aqui com a resposta perdida na rede. A lista à vista não serve (tem aba, busca e página), então pergunta
 * à API por aquele lead. Sem resposta dela, ou com a de uma API que ainda não conhece o `lead` e manda a fila toda,
 * não afirma que ele voltou ao Gerente.
 */
export async function comoOEnvioAcabou(
	envio: { leadId: string },
	porque: 'expirou' | 'saiu',
	ler: (caminho: string) => Promise<{ leads: { id: string }[] }> = chamarApi,
): Promise<string> {
	try {
		const { leads } = await ler(caminhoComFiltros('/hub/corretor/leads', { lead: envio.leadId }))
		if (leads.some(l => l.id === envio.leadId)) return JA_NA_SUA_FILA
		if (leads.length) return AVISO_VELHO
	} catch {
		return AVISO_VELHO
	}
	return textoDoEnvioEncerrado(porque === 'expirou' ? 'ENVIO_EXPIRADO' : 'ENVIO_NAO_ENCONTRADO')
}

/**
 * A aba da B02 pela URL: `?estado=RECUPERADO` abre a aba "Recuperado" (125-A, D-6; antes só o seletor "Todos os
 * status" a dava). Estado que a fila não conhece cai em "Todos".
 */
export function abaDoCorretor(consulta: ConsultaDaUrl): AbaDeLeads {
	return lerFiltro(consulta, 'estado', ESTADOS) ?? 'TODOS'
}

/** B02 e B03 ligadas à API. O status (a aba) e a busca moram na URL (task 20). */
export function LeadsDoCorretorConectada({ iniciais, nome }: { iniciais: string; nome: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const aba = abaDoCorretor(consulta)
	const busca = useBuscaNaUrl(consulta, trocar)
	const pagina = lerPagina(consulta)
	/** O botão "Mais recentes / Mais antigos" (17/11): sem `?ordem=`, os mais recentes. */
	const ordem = lerOrdemDosLeads(consulta.get('ordem'))
	const [liberando, setLiberando] = useState<string | null>(null)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	/**
	 * A trava da B03 é uma ref, como a da B03.1: dois toques no mesmo tick passariam pelo `enviando` antes de
	 * ele mudar, e o primário que gira não usa mais `disabled` (task 101).
	 */
	const travaDaLiberacao = useRef(false)
	const [erro, setErro] = useState<string | undefined>()
	/**
	 * A recusa que fechou a B03 (`confirmarLiberacao`) ou a B03.1 (`confirmarEncerramento`), sobre a lista
	 * relida até a próxima ação.
	 */
	const [erroDaLiberacao, setErroDaLiberacao] = useState<string | undefined>()
	/** O lead da B03.1 aberta, guardado ao abrir: a releitura pode tirar a linha antes de o diálogo fechar. */
	const [encerrando, setEncerrando] = useState<{ id: string; nome: string; detalhe: string } | null>(null)
	const [enviandoEncerramento, setEnviandoEncerramento] = useState(false)
	const [erroDoEncerramento, setErroDoEncerramento] = useState<string | undefined>()
	/** A trava é uma ref: dois toques no mesmo tick passariam pelo estado antes de ele mudar. */
	const travaDoEncerramento = useRef(false)
	/** Registrar o contato avança o lead: um clique, um registro, com o anel no link. */
	const contato = useAcao(mensagemDoContato)
	/** Aceitar e recusar o envio do Gerente (task 63): toda recusa é de envio que mudou, e a fila relê. */
	const resposta = useAcao(mensagemDaResposta)
	/**
	 * O "Informar CPF" aberto (pedido de 04/11), com o lead guardado ao abrir: a releitura pode tirá-lo da lista
	 * antes de o diálogo fechar.
	 */
	const [informando, setInformando] = useState<{ id: string; subtitulo: string } | null>(null)
	const [cpfInformado, setCpfInformado] = useState('')
	const [erroDoCpfInformado, setErroDoCpfInformado] = useState<string | undefined>()
	const vinculo = useAcao(mensagemDoVinculo)
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const limparAviso = useCallback(() => setAviso(null), [])
	const leitura = useLeitura<LeadsLidos>(
		caminhoComFiltros('/hub/corretor/leads', {
			estado: aba === 'TODOS' ? null : aba,
			busca: busca.aplicada,
			pagina: String(pagina),
			// sempre, a padrão inclusive: a API sem ordem põe o mais parado primeiro
			ordem,
		}),
		{ manterAoTrocar: true },
	)
	/**
	 * O prazo de 5 minutos anda na tela: o envio que expira sai da lista sem esperar a releitura. Contado do
	 * `agora` do servidor, e não do relógio do aparelho (review da #189).
	 */
	const agora = useAgoraDoServidor(leitura.estado === 'pronta' ? leitura.dados.agora : undefined, 1_000)
	/** O "Novo lead" também aqui, e não só na visão geral (06/11, a gerente no celular). Relê a fila. */
	const novoLead = useNovoLead(leitura.recarregar)
	const navbar = {
		ativa: 'leads' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: acaoNovoLead(novoLead.abrir),
	}

	const dados = leitura.estado === 'pronta' ? leitura.dados : null
	const paginas = usePaginaNaUrl(consulta, trocar, dados?.pagina, dados?.leads.length ?? 0, leitura.relendo)
	const vivos = dados ? enviadosNoPrazo(dados.enviados ?? [], agora) : null
	/** O envio da última resposta e qual foi: a folha gira o botão certo e mostra só o erro dela (task 130.7). */
	const [respondido, setRespondido] = useState<{ envioId: string; acao: 'aceite' | 'recusa' } | null>(null)
	/** O texto do envio que acabou sem resposta desta tela, no lugar do erro de antes. */
	const dizerQueAcabou = (texto: string) => {
		contato.limparErro()
		resposta.limparErro()
		setErroDaLiberacao(texto)
	}
	const folha = useFolhaDoEnvio({
		vivos,
		agora,
		leadDoAviso: lerId(consulta, 'lead'),
		tirarOAvisoDaUrl: () => trocar({ lead: null }),
		respondendo: resposta.ocupada !== null,
		// o "Liberar" some com a linha dele, e o `liberando` fica: conta o que está à vista
		outroDialogo: !!(
			dados?.leads.some(l => l.id === liberando) ||
			encerrando ||
			informando ||
			novoLead.aberto
		),
		recarregarComResultado: leitura.recarregarComResultado,
		leituras: leitura.leiturasBemSucedidas,
		aoAcabar: async (envio, porque) => {
			resposta.limparErro()
			const texto = await comoOEnvioAcabou(envio, porque)
			if (texto !== JA_NA_SUA_FILA) return dizerQueAcabou(texto)
			setAviso({ texto, chave: Date.now() })
			await leitura.recarregar()
		},
		aoAvisoVelho: () => dizerQueAcabou(AVISO_VELHO),
	})
	const linhas: LeadDoCorretor[] =
		dados?.leads.map(l => ({
			id: l.id,
			nome: l.cliente,
			cpf: l.cpf || '—',
			whatsapp: l.telefone ? mascararTelefone(l.telefone) : null,
			// Sem o Serasa no fluxo (task 58), a API não tem motivo a dar: fica vazio, e a célula da tabela e a linha do cartão somem.
			motivo: l.motivoDoBloqueio ?? '',
			espera: duracaoDesde(l.esperandoDesdeEm, agora),
			estado: l.estado,
			podeLiberar: l.podeLiberar,
			podeEncerrar: l.podeEncerrar ?? false,
			contato: rotuloDoContato(l.estado, l.proximoContato),
			origem: rotuloDaOrigem(l.origem),
			// o lead em atendimento sem jornada não tem outra ação na linha (re-review da #183)
			href: l.clienteId ? `/dwhub/clientes/${l.clienteId}` : null,
			podeInformarCpf: podeInformarCpf(l),
		})) ?? []

	if (!dados)
		return (
			<>
				<EstadoDaTela
					forma={ESQUELETO_DA_TELA.B02}
					navbar={navbar}
					erro={leitura.estado === 'erro' ? leitura.erro : undefined}
				/>
				{novoLead.dialogo}
			</>
		)

	const escolhido = dados.leads.find(l => l.id === liberando)

	const fechar = () => {
		setLiberando(null)
		setMotivo('')
		setErro(undefined)
	}

	const confirmar = async () => {
		if (!escolhido || travaDaLiberacao.current) return
		travaDaLiberacao.current = true
		setEnviando(true)
		setErro(undefined)
		try {
			await confirmarLiberacao({
				liberar: () => chamarApi(`/leads/${escolhido.id}/liberacao`, { metodo: 'POST', corpo: { motivo } }),
				reler: leitura.recarregar,
				fechar,
				errarNoDialogo: setErro,
				errarNaTela: setErroDaLiberacao,
			})
		} finally {
			// só solta depois de `confirmarLiberacao` reler e fechar
			travaDaLiberacao.current = false
			setEnviando(false)
		}
	}

	const abrirLiberacao = (id: string) => {
		// O erro de um "Registrar" anterior esconderia o da liberação (os dois dividem o ErroFlutuante).
		contato.limparErro()
		resposta.limparErro()
		setErroDaLiberacao(undefined)
		setLiberando(id)
	}

	const abrirEncerramento = (id: string) => {
		const lead = dados.leads.find(l => l.id === id)
		if (!lead) return
		contato.limparErro()
		resposta.limparErro()
		setErroDaLiberacao(undefined)
		setErroDoEncerramento(undefined)
		setEncerrando({
			id,
			nome: lead.cliente,
			// o lead da captura não tem CPF (task 63): o contato dele é o WhatsApp
			detalhe: lead.cpf
				? `CPF ${lead.cpf}`
				: lead.telefone
					? `WhatsApp ${mascararTelefone(lead.telefone)}`
					: 'Sem CPF cadastrado',
		})
	}

	const fecharEncerramento = () => {
		setEncerrando(null)
		setErroDoEncerramento(undefined)
	}

	/**
	 * Confirma a B03.1 (task 101). Encerrou: relê, fecha e avisa, dizendo se a lista não foi relida
	 * (`avisoDoSucesso`). Recusa de linha velha ou falha depois do commit (`encerramentoFechaODialogo`):
	 * relê, fecha e deixa o texto sobre a lista relida, com "A lista foi atualizada." só se a releitura deu
	 * certo (padrão do `confirmarOutro` da B05). Outra recusa: o texto fica no diálogo, aberto. A trava só
	 * solta depois da releitura e do fechamento.
	 */
	const confirmarEncerramento = async () => {
		if (!encerrando || travaDoEncerramento.current) return
		travaDoEncerramento.current = true
		setEnviandoEncerramento(true)
		setErroDoEncerramento(undefined)
		try {
			try {
				await chamarApi(`/leads/${encerrando.id}/encerramento`, { metodo: 'POST' })
			} catch (falha) {
				if (encerramentoFechaODialogo(falha)) {
					const relida = await leitura.recarregarComResultado()
					fecharEncerramento()
					setErroDaLiberacao(mensagemDoEncerramentoDoLead(falha, relida))
				} else {
					setErroDoEncerramento(mensagemDoEncerramentoDoLead(falha))
				}
				return
			}
			const relida = await leitura.recarregarComResultado()
			fecharEncerramento()
			setAviso({ texto: avisoDoSucesso('Lead encerrado.', relida), chave: Date.now() })
		} finally {
			travaDoEncerramento.current = false
			setEnviandoEncerramento(false)
		}
	}

	/**
	 * Aceitou: relê (o lead entra na fila dele) e avisa. Recusa do envio (expirou, já respondido, saiu da
	 * fila): relê, e o texto fica sobre a lista relida, sem o envio.
	 */
	const responder = async (envioId: string, acao: 'aceite' | 'recusa') => {
		contato.limparErro()
		setErroDaLiberacao(undefined)
		const ok = await resposta.executar(envioId, async () => {
			setRespondido({ envioId, acao })
			try {
				await chamarApi(`/leads/envios/${envioId}/${acao}`, { metodo: 'POST' })
				folha.encerrar(envioId)
			} catch (falha) {
				if (respostaEncerraOEnvio(falha)) folha.encerrar(envioId)
				throw falha
			} finally {
				await leitura.recarregar()
			}
		})
		if (ok)
			setAviso({
				texto:
					acao === 'aceite'
						? 'Lead aceito. Ele está na sua fila.'
						: 'Lead recusado. Ele volta para o Gerente.',
				chave: Date.now(),
			})
	}

	const aberta = folha.aberta
	/** O erro da resposta dada na folha aparece nela; os outros, no aviso flutuante. */
	const erroNaFolha = aberta && respondido?.envioId === aberta.envioId ? resposta.erro : undefined

	const abrirInformarCpf = (id: string) => {
		const lead = dados.leads.find(l => l.id === id)
		if (!lead) return
		contato.limparErro()
		resposta.limparErro()
		vinculo.limparErro()
		setErroDaLiberacao(undefined)
		setCpfInformado('')
		setErroDoCpfInformado(undefined)
		setInformando({
			id,
			subtitulo: lead.telefone
				? `${lead.cliente} · WhatsApp ${mascararTelefone(lead.telefone)}`
				: lead.cliente,
		})
	}

	const fecharInformarCpf = () => {
		setInformando(null)
		vinculo.limparErro()
	}

	/**
	 * Vinculou: relê (o lead ganha cliente e o nome vira link), fecha e avisa. Recusa de linha velha (o lead mudou
	 * desde a leitura): relê, fecha e deixa o texto sobre a lista. O resto (CPF fora da carteira) fica no diálogo.
	 */
	const confirmarInformarCpf = async () => {
		if (!informando || vinculo.ocupada) return
		const invalido = erroDoCpfDoVinculo(cpfInformado)
		setErroDoCpfInformado(invalido)
		if (invalido) return
		let velha: unknown = null
		let resultado: { clienteNovo: boolean; fundido: boolean } | null = null
		const ok = await vinculo.executar(informando.id, async () => {
			try {
				resultado = await chamarApi(caminhoDoVinculo(informando.id), {
					metodo: 'POST',
					corpo: corpoDoVinculo({ cpf: cpfInformado }),
				})
			} catch (falha) {
				if (!vinculoComLinhaVelha(falha)) throw falha
				velha = falha
			}
			await leitura.recarregar()
		})
		if (!ok) return
		fecharInformarCpf()
		if (velha) return setErroDaLiberacao(mensagemDoVinculo(velha))
		if (resultado) setAviso({ texto: avisoDoVinculo(resultado), chave: Date.now() })
	}

	const registrarContato = async (id: string) => {
		const lead = dados.leads.find(l => l.id === id)
		const proximo = lead?.proximoContato
		if (!proximo) return
		setErroDaLiberacao(undefined)
		resposta.limparErro()
		await contato.executar(id, async () => {
			await chamarApi(`/leads/${id}/contato`, { metodo: 'PATCH', corpo: { estado: proximo } })
			await leitura.recarregar()
		})
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<LeadsDoCorretor
				iniciais={iniciais}
				aoNovoLead={novoLead.abrir}
				subtitulo={`${plural(dados.contagem.TODOS, 'pessoa bloqueada', 'pessoas bloqueadas')} na simulação que ainda podem virar cliente`}
				contagem={dados.contagem}
				abaAtiva={aba}
				busca={busca.texto}
				leads={linhas}
				paginacao={{ pagina: dados.pagina, aoIrPara: paginas.aoIrPara }}
				ordem={
					dados.ordem !== undefined
						? { ordem, aoTrocar: nova => trocar({ ordem: ordemNaUrl(nova) }) }
						: undefined
				}
				aoTrocarAba={nova => trocar({ estado: nova === 'TODOS' ? null : nova })}
				aoBuscar={busca.aoMudar}
				aoTrocarFiltros={trocar}
				// o `pagina.total` é o do recorte (aba e busca); enquanto a lista relê, sem número (D-2)
				total={leitura.recarregando ? undefined : dados.pagina?.total}
				aoLiberar={abrirLiberacao}
				aoEncerrar={abrirEncerramento}
				encerramento={
					encerrando
						? {
								nome: encerrando.nome,
								detalhe: encerrando.detalhe,
								enviando: enviandoEncerramento,
								erro: erroDoEncerramento,
								aoCancelar: fecharEncerramento,
								aoConfirmar: confirmarEncerramento,
							}
						: undefined
				}
				aoInformarCpf={abrirInformarCpf}
				// o foco de retorno dos três diálogos: o ⋯ desta linha, se ela ainda o tem, e senão a região da lista
				leadDoDialogo={liberando ?? encerrando?.id ?? informando?.id ?? null}
				vinculo={
					informando
						? {
								subtitulo: informando.subtitulo,
								sugestao: null,
								escolha: 'cpf',
								cpf: cpfInformado,
								erroDoCpf: erroDoCpfInformado,
								vinculando: vinculo.ocupada === informando.id,
								erro: vinculo.erro,
								aoDigitarCpf: cpf => {
									setCpfInformado(mascararCpf(cpf))
									setErroDoCpfInformado(undefined)
								},
								aoCancelar: fecharInformarCpf,
								aoConfirmar: confirmarInformarCpf,
							}
						: undefined
				}
				aoRegistrarContato={registrarContato}
				registrandoContato={contato.ocupada}
				folha={
					aberta
						? {
								id: aberta.envioId,
								nome: aberta.cliente,
								procura: aberta.procura,
								anuncio: aberta.anuncio,
								tempo: contagemDoPrazo(aberta.expiraEm, agora),
								respondendo: resposta.ocupada === aberta.envioId ? (respondido?.acao ?? null) : null,
								erro: erroNaFolha,
								aoAceitar: () => responder(aberta.envioId, 'aceite'),
								aoRecusar: () => responder(aberta.envioId, 'recusa'),
								aoFechar: () => {
									resposta.limparErro()
									folha.fechar()
								},
							}
						: undefined
				}
				enviados={(vivos ?? []).map(e => ({
					id: e.envioId,
					nome: e.cliente,
					origem: rotuloDaOrigem(e.origem),
					enviadoPor: `Enviado por ${e.enviadoPor}`,
					prazo: prazoRestante(e.expiraEm, agora),
				}))}
				aoAceitar={id => responder(id, 'aceite')}
				aoRecusar={id => responder(id, 'recusa')}
				respondendo={resposta.ocupada}
				liberacao={
					escolhido && {
						lead: escolhido.cpf ? `${escolhido.cliente} · CPF ${escolhido.cpf}` : escolhido.cliente,
						explicacao:
							// O "Liberar" só aparece com a jornada parada no app (bloqueada pelo bureau antes da task 58, ou
							// no CPF): é o que ele destrava (review da #183).
							'A jornada deste cliente está parada no app. Liberar permite que ele siga o cadastro. A ação não precisa de aprovação, mas fica registrada na auditoria com o seu nome.',
						motivo,
						registro: `Registro imutável · ${dataHora(agora)} · ${nome}`,
						origem: rotuloDaOrigem(escolhido.origem),
						observacao: escolhido.observacao,
						liberando: enviando,
						erro,
						aoEscrever: setMotivo,
						aoCancelar: fechar,
						aoConfirmar: confirmar,
					}
				}
			/>
			<ErroFlutuante texto={contato.erro ?? (erroNaFolha ? undefined : resposta.erro) ?? erroDaLiberacao} />
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={limparAviso} />
			{novoLead.dialogo}
		</EsmaeceAoRecarregar>
	)
}
