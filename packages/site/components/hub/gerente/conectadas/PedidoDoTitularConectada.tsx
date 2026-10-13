'use client'

import { Ban, FileDown, Pause, Play, Plus, RefreshCw, RotateCcw, Send, ShieldCheck } from 'lucide-react'
import { useRef, useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { mascararTelefone } from '@/lib/hub/cadastroDeCliente'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { textoGeralDaAcao } from '@/lib/hub/falhas'
import { data, diaMes, iniciais, listaPorExtenso } from '@/lib/hub/formatar'
import { titularNaA16 } from '@/lib/hub/titularDoPedido'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { ItemDoHistorico } from '../../Historico'
import type { TomSelo } from '../../Selo'
import {
	type ArquivoDaCopia,
	CopiaDosDados,
	CorrecaoDeDados,
	type DadosCorrigiveis,
	DescricaoDoPedido,
	type EstadoDaCopia,
	RespostaEnviada,
} from '../ColunaDoPedido'
import {
	type CanalDaResposta,
	ComentarPedido,
	ConfirmarIdentidade,
	type MeioDeConfirmacao,
	type MotivoDaRecusa,
	PausarPedido,
	RecusarPedido,
	ResponderPedido,
} from '../DialogosDoPedido'
import { type AcaoDoPedido, PedidoDoTitular } from '../PedidoDoTitular'
import {
	CANAL_DO_PEDIDO,
	ENTREGA_DA_RESPOSTA,
	type EstadoDoPedido,
	MEIO_DE_CONFIRMACAO,
	TIPO_DO_PEDIDO,
	TITULO_DO_PEDIDO,
	type TipoDoPedido,
} from '../rotulosDoPedido'

type TipoDeEvento =
	| 'RECEBIDO'
	| 'IDENTIDADE_CONFIRMADA'
	| 'ANALISE_INICIADA'
	| 'PAUSADO'
	| 'RETOMADO'
	| 'COMENTARIO'
	| 'DADOS_CORRIGIDOS'
	| 'AVISO_ENVIADO'
	| 'RESPONDIDO'
	| 'RECUSADO'
	| 'RESPOSTA_REENVIADA'
	| 'COPIA_GERADA'
	| 'LINK_REENVIADO'
	| 'LINK_COPIADO'
	| 'COPIA_EXPIRADA'

/** O que `GET /hub/admin/pedidos-do-titular/:id` devolve (DetalheDoPedidoDoTitularOutputSchema). */
interface DetalheLido {
	pedido: {
		id: string
		tipo: TipoDoPedido
		canal: keyof typeof CANAL_DO_PEDIDO
		estado: EstadoDoPedido
		descricao: string
		recebidoEm: Date
		venceEm: Date
		diasRestantes: number | null
		meioConfirmacao: MeioDeConfirmacao | null
		motivoRecusa: MotivoDaRecusa | null
		respostaEmail: 'PENDENTE' | 'ENVIADO' | 'FALHOU' | 'SEM_EMAIL' | null
		respostaCanal: CanalDaResposta | null
		registradoPor: string | null
		encerradoEm: Date | null
	}
	titular: {
		/** Um dos dois (task 75): o cliente, ou o lead da página de captura, sem CPF. A API de antes não manda `leadId`. */
		clienteId: string | null
		leadId?: string | null
		nome: string | null
		cpf: string | null
		email: string | null
		telefone: string | null
		endereco: string | null
		ehLead: boolean
		negociacaoAtiva: boolean
		situacao: {
			negociacao: { id: string; etapa: string } | null
			processo: { id: string; etapa: string; protocolo: string | null } | null
			contratoAssinado: boolean
			corretor: string | null
			correspondente: string | null
		}
	}
	respostaSugerida: string | null
	/** Só em pedido de cópia depois da primeira geração: contagens e datas, nunca o link. */
	copia: {
		geradaEm: Date
		expiraEm: Date
		expirada: boolean
		secoes: number
		arquivos: number
		bytes: number
	} | null
	historico: {
		id: string
		tipo: TipoDeEvento
		em: Date
		autor: string | null
		texto: string | null
		dados: Record<string, unknown>
	}[]
}

type Dialogo = 'identidade' | 'pausa' | 'resposta' | 'recusa' | 'comentario' | null

const URGENTE_EM_DIAS = 3

const ETAPA_DA_NEGOCIACAO: Record<string, string> = {
	INICIADA: 'Negociação iniciada',
	FINANCIAMENTO_EM_ANDAMENTO: 'Financiamento em andamento',
	CONTRATO_ASSINADO: 'Contrato assinado',
	IMOVEL_ENTREGUE: 'Imóvel entregue',
}

const ETAPA_DO_PROCESSO: Record<string, string> = {
	DOCUMENTOS_RECEBIDOS: 'Documentos recebidos',
	ANALISE_CREDITO: 'Crédito aprovado',
	SIMULACAO: 'Simulação',
	DOCUMENTACAO_ENVIADA: 'Documentação enviada',
	AGUARDANDO_ASSINATURA: 'Aguardando assinatura',
	EM_ANALISE: 'Em análise',
	INCONFORME: 'Não está em conformidade',
	CONFORME: 'Em conformidade',
	CANCELADO: 'Cancelado',
	CREDITO_NAO_APROVADO: 'Crédito não aprovado',
}

/** A16 · Situação do titular: o que justifica uma recusa (negociação, processo, contrato). */
function situacaoDoTitular(
	s: DetalheLido['titular']['situacao'],
): { rotulo: string; valor: string; tom?: 'apagado' }[] {
	const nenhum = (rotulo: string, valor: string) => ({ rotulo, valor, tom: 'apagado' as const })
	return [
		s.negociacao
			? { rotulo: 'Negociação', valor: ETAPA_DA_NEGOCIACAO[s.negociacao.etapa] ?? s.negociacao.etapa }
			: nenhum('Negociação', 'Sem negociação ativa'),
		s.processo
			? {
					rotulo: 'Processo de financiamento',
					valor: [ETAPA_DO_PROCESSO[s.processo.etapa] ?? s.processo.etapa, s.processo.protocolo]
						.filter(Boolean)
						.join(' · '),
				}
			: nenhum('Processo de financiamento', '—'),
		{ rotulo: 'Contrato assinado', valor: s.contratoAssinado ? 'Sim' : 'Não' },
		s.corretor ? { rotulo: 'Corretor', valor: s.corretor } : nenhum('Corretor', '—'),
		s.correspondente ? { rotulo: 'Correspondente', valor: s.correspondente } : nenhum('Correspondente', '—'),
	]
}

const ERRO: Record<string, string> = {
	PEDIDO_EM_ESTADO_INVALIDO: 'O pedido mudou enquanto você estava aqui. Recarregue a página.',
	RESPOSTA_SEM_CANAL: 'O titular não tem e-mail: escolha por onde a resposta foi entregue.',
	RESPOSTA_SEM_NOME_DO_BANCO:
		'Troque "[nome do banco]" pelo banco que analisa o crédito deste titular antes de enviar.',
	CORRECAO_SEM_CAMPOS: 'Nada mudou: altere pelo menos um campo antes de salvar.',
	CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO: 'Só pedido de correção altera o cadastro.',
	RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO:
		'Sem identidade confirmada, ou com o prazo pausado, só dá para recusar por identidade não confirmada.',
	REENVIO_SEM_FALHA: 'A resposta já foi entregue.',
	COPIA_NAO_GERADA: 'Gere a cópia antes de responder: os links vão junto com a resposta.',
	COPIA_EXPIRADA: 'A cópia expirou. Gere de novo antes de continuar.',
	COPIA_GRANDE_DEMAIS: 'Os documentos do titular passam de 50 MB e não cabem numa cópia só.',
	TITULAR_SEM_EMAIL: 'O titular não tem e-mail: copie os links e mande pelo telefone cadastrado.',
	TITULAR_TEM_EMAIL: 'O titular tem e-mail: os links vão pela resposta.',
	CAMPO_FORA_DO_LEAD: 'O lead da página de contato só tem o nome e o WhatsApp: são os dois que se corrigem.',
	TELEFONE_DE_OUTRO_LEAD:
		'Outro lead da página de contato já tem esse WhatsApp. Se for a mesma pessoa, vincule os dois ao cliente na fila de leads.',
	LEAD_NAO_ENCONTRADO: 'O lead deste pedido não está mais na fila. Recarregue a página.',
}

/** Mesmo tom do "envio falhou" da A16.7: o que aconteceu e o que fazer. */
const LINKS_ANTIGOS_VALENDO = 'Os links antigos podem continuar válidos até a limpeza diária.'

const LINK_NAO_CHEGOU = 'O e-mail com os links não chegou: o provedor não respondeu. Tente reenviar o link.'

/** O erro de uma ação da A16 como a tela o diz; o 401, o 403 e a falha depois do commit antes (task 48). */
export const mensagemDoErroDoPedido = (falha: unknown) =>
	textoGeralDaAcao(falha) ??
	((falha instanceof ErroDaApi && falha.codigo && ERRO[falha.codigo]) ||
		'Não foi possível concluir. Tente de novo.')

const IDENTIDADE_POR_EXTENSO: Record<MeioDeConfirmacao, string> = {
	CONTATO_CADASTRADO: 'identidade conferida pelo contato cadastrado',
	DOCUMENTO_CONFERIDO: 'identidade conferida por documento',
}

/**
 * A nota da correção (A16.3): quem da negociação ativa recebe o aviso — o correspondente e o
 * corretor, pelo mesmo critério de `avisadosDaCorrecao` na API. Sem nenhum dos dois ativos, a API
 * avisa a administração.
 */
function quemSeraAvisado(s: DetalheLido['titular']['situacao']): string {
	const pessoas = [
		s.correspondente ? `${s.correspondente} (correspondente)` : null,
		s.corretor ? `${s.corretor} (corretor)` : null,
	].filter((p): p is string => p !== null)
	if (pessoas.length === 0) return 'O Gerente será avisado: há negociação ativa. O aviso fica no histórico.'
	const lista = listaPorExtenso(pessoas)
	return `${lista} ${pessoas.length > 1 ? 'serão avisados' : 'será avisado'}: há negociação ativa. O aviso fica no histórico.`
}

/** O `ENVIO_ESQUECIDO_MS` da API (`titular/enums`): passado disso, ninguém mais conclui o envio. */
const ENVIO_ESQUECIDO_MS = 60_000

/** Resposta que ficou `PENDENTE` além do limite: a A16 mostra "Envio pendente" e oferece reenviar. */
function envioEsquecido(d: DetalheLido): boolean {
	const { respostaEmail, encerradoEm } = d.pedido
	return (
		respostaEmail === 'PENDENTE' &&
		encerradoEm !== null &&
		Date.now() - new Date(encerradoEm).getTime() >= ENVIO_ESQUECIDO_MS
	)
}

function situacao(d: DetalheLido): { texto: string; tom: TomSelo } {
	const p = d.pedido
	if (p.estado === 'AGUARDANDO_TITULAR') return { texto: 'Aguardando titular', tom: 'warn' }
	if (p.estado === 'RESPONDIDO' || p.estado === 'RECUSADO') {
		if (p.respostaEmail === 'FALHOU') return { texto: 'Envio falhou', tom: 'danger' }
		if (envioEsquecido(d)) return { texto: 'Envio pendente', tom: 'warn' }
		const quando = p.encerradoEm ? diaMes(new Date(p.encerradoEm)) : ''
		return p.estado === 'RESPONDIDO'
			? { texto: `Respondido em ${quando}`, tom: 'green' }
			: { texto: `Recusado em ${quando}`, tom: 'danger' }
	}
	const dias = p.diasRestantes ?? 0
	const vence = diaMes(p.venceEm)
	if (dias < 0) return { texto: `Venceu em ${vence}`, tom: 'danger' }
	const texto = `Vence em ${dias === 1 ? '1 dia' : `${dias} dias`} · ${vence}`
	if (dias <= URGENTE_EM_DIAS) return { texto, tom: 'danger' }
	return { texto, tom: p.estado === 'EM_ANALISE' ? 'info' : 'neutro' }
}

function acoes(d: DetalheLido, abrir: (dialogo: Dialogo) => void, reenviar: () => void): AcaoDoPedido[] {
	const pausar: AcaoDoPedido = {
		rotulo: 'Pausar prazo',
		icone: Pause,
		variante: 'secundario',
		aoClicar: () => abrir('pausa'),
	}
	const recusar: AcaoDoPedido = {
		rotulo: 'Recusar pedido',
		icone: Ban,
		variante: 'secundario',
		aoClicar: () => abrir('recusa'),
	}
	switch (d.pedido.estado) {
		case 'RECEBIDO':
			return [
				pausar,
				{
					rotulo: 'Confirmar identidade',
					icone: ShieldCheck,
					variante: 'primario',
					aoClicar: () => abrir('identidade'),
				},
			]
		case 'IDENTIDADE_CONFIRMADA':
			return [pausar, recusar, { rotulo: 'Iniciar análise', icone: Play, variante: 'primario' }]
		case 'EM_ANALISE':
			return [
				pausar,
				recusar,
				{ rotulo: 'Enviar resposta', icone: Send, variante: 'primario', aoClicar: () => abrir('resposta') },
			]
		case 'AGUARDANDO_TITULAR':
			// Pausado depois da identidade confirmada não recusa da pausa: retoma e recusa pelo motivo real.
			return d.pedido.meioConfirmacao
				? [{ rotulo: 'Retomar prazo', icone: Play, variante: 'primario' }]
				: [recusar, { rotulo: 'Retomar prazo', icone: Play, variante: 'primario' }]
		default:
			if (d.pedido.respostaEmail === 'FALHOU' || envioEsquecido(d))
				return [{ rotulo: 'Reenviar resposta', icone: RotateCcw, variante: 'primario', aoClicar: reenviar }]
			// Pedido de cópia respondido por e-mail: o titular perdeu o link, ou ele venceu.
			return d.pedido.tipo === 'COPIA' && d.pedido.estado === 'RESPONDIDO' && d.titular.email && d.copia
				? [{ rotulo: 'Reenviar link', icone: Send, variante: 'primario' }]
				: []
	}
}

const ROTULO_DO_EVENTO: Record<TipoDeEvento, string> = {
	RECEBIDO: 'Recebido',
	IDENTIDADE_CONFIRMADA: 'Identidade confirmada',
	ANALISE_INICIADA: 'Em análise',
	PAUSADO: 'Aguardando titular',
	RETOMADO: 'Prazo retomado',
	COMENTARIO: 'Comentário',
	DADOS_CORRIGIDOS: 'Dados corrigidos',
	AVISO_ENVIADO: 'Aviso enviado',
	RESPONDIDO: 'Resposta enviada',
	RECUSADO: 'Pedido recusado',
	RESPOSTA_REENVIADA: 'Resposta reenviada',
	COPIA_GERADA: 'Cópia gerada',
	LINK_REENVIADO: 'Link reenviado',
	LINK_COPIADO: 'Link copiado',
	COPIA_EXPIRADA: 'Cópia expirada',
}

const CAMPO_POR_EXTENSO: Record<string, string> = {
	nome: 'nome',
	email: 'e-mail',
	telefone: 'telefone',
	endereco: 'endereço',
}

const PAPEL_AVISADO: Record<string, string> = {
	CORRESPONDENTE: 'correspondente',
	CORRETOR: 'corretor',
	GERENTE: 'Gerente',
	/** O histórico guarda o papel da época: pedidos avisados antes da fase 2 dizem ADMIN_GERAL. */
	ADMIN_GERAL: 'Gerente',
	/** Avisos gravados antes da 0048 dizem DONO: a migration renomeia o papel das pessoas, não o histórico. */
	DONO: 'Gerente',
}

/** "Correspondente e corretor avisados", "Corretor avisado" — quem recebeu o aviso de fato. */
export function quemFoiAvisado(dados: Record<string, unknown>): string {
	const papeis = [
		...new Set(((dados.avisados as { papel: string }[]) ?? []).map(a => PAPEL_AVISADO[a.papel] ?? a.papel)),
	]
	const lista = listaPorExtenso(papeis) || 'ninguém'
	const frase = lista.charAt(0).toUpperCase() + lista.slice(1)
	return `${frase} ${papeis.length > 1 ? 'avisados' : 'avisado'}`
}

function historico(d: DetalheLido): ItemDoHistorico[] {
	const { estado, respostaEmail } = d.pedido
	const itens: ItemDoHistorico[] = d.historico.map((e, i) => {
		const ultimo = i === d.historico.length - 1
		const quando = diaMes(e.em)
		const base = { id: e.id, rotulo: ROTULO_DO_EVENTO[e.tipo], quando }
		switch (e.tipo) {
			case 'ANALISE_INICIADA':
				return { ...base, tom: estado === 'EM_ANALISE' ? 'atual' : 'feito' }
			case 'PAUSADO':
				return {
					...base,
					tom: estado === 'AGUARDANDO_TITULAR' && ultimo ? 'pausa' : 'feito',
					texto: e.texto ?? undefined,
				}
			case 'COMENTARIO':
				return {
					...base,
					rotulo: `Comentário de ${e.autor ?? 'alguém da equipe'}`,
					tom: 'comentario',
					texto: e.texto ?? undefined,
				}
			case 'AVISO_ENVIADO':
				return { ...base, rotulo: quemFoiAvisado(e.dados), tom: 'feito' }
			case 'DADOS_CORRIGIDOS': {
				const campos = ((e.dados.campos as string[]) ?? []).map(c => CAMPO_POR_EXTENSO[c] ?? c)
				return { ...base, rotulo: `Dados corrigidos: ${campos.join(', ')}`, tom: 'feito' }
			}
			case 'RESPONDIDO':
			case 'RECUSADO':
				return {
					...base,
					tom: respostaEmail === 'FALHOU' ? 'falha' : 'feito',
					quando: respostaEmail === 'FALHOU' ? 'falhou' : envioEsquecido(d) ? 'pendente' : quando,
				}
			// O reenvio é gravado com o resultado do e-mail: o que não chegou aparece como falho.
			case 'LINK_REENVIADO':
				return e.dados.envio === 'FALHOU'
					? { ...base, rotulo: 'Reenvio do link falhou', tom: 'falha' }
					: { ...base, tom: 'feito' }
			default:
				return { ...base, tom: 'feito' }
		}
	})
	if (estado !== 'RESPONDIDO' && estado !== 'RECUSADO') {
		if (!d.pedido.meioConfirmacao) {
			itens.push({
				id: 'identidade',
				rotulo: 'Identidade confirmada',
				quando: 'pendente',
				tom: 'pendente',
				icone: ShieldCheck,
			})
		}
		itens.push({ id: 'resposta', rotulo: 'Resposta ao titular', quando: 'pendente', tom: 'pendente' })
	}
	return itens
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** "4,2 MB", "850 KB": o tamanho da cópia como quem atende lê. */
function tamanho(bytes: number): string {
	const mb = bytes / (1024 * 1024)
	if (mb >= 1) return `${mb.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
	return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function estadoDaCopia(copia: DetalheLido['copia']): EstadoDaCopia {
	if (!copia) return { tipo: 'nao-gerada' }
	if (copia.expirada) return { tipo: 'expirada', expirouEm: diaMes(copia.expiraEm) }
	return {
		tipo: 'gerada',
		geradaEm: diaMes(copia.geradaEm),
		expiraEm: diaMes(copia.expiraEm),
		conteudo: [
			plural(copia.secoes, 'seção com dados', 'seções com dados'),
			plural(copia.arquivos, 'documento', 'documentos'),
			tamanho(copia.bytes),
		].join(' · '),
	}
}

/**
 * O botão do painel: gerar em análise (de novo, se já há uma viva), e depois da resposta só quando a
 * cópia venceu e o titular não tem e-mail — com e-mail, o "Reenviar link" do cabeçalho regera sozinho.
 */
function acaoDaCopia(
	d: DetalheLido,
): { rotulo: string; icone: typeof FileDown; variante: 'primario' | 'secundario'; aviso?: string } | null {
	const viva = d.copia !== null && !d.copia.expirada
	if (d.pedido.estado === 'EM_ANALISE') {
		if (!viva) return { rotulo: 'Gerar cópia', icone: FileDown, variante: 'primario' }
		// Com e-mail, nenhum link saiu ainda (vai com a resposta); sem e-mail, os copiados deixam de valer.
		return {
			rotulo: 'Gerar de novo',
			icone: RefreshCw,
			variante: 'secundario',
			aviso: d.titular.email ? undefined : 'Os links já copiados deixam de valer.',
		}
	}
	if (d.pedido.estado === 'RESPONDIDO' && !viva && !d.titular.email) {
		return { rotulo: 'Gerar cópia', icone: FileDown, variante: 'primario' }
	}
	return null
}

/** A16 ligada à API: o detalhe, as ações do estado e os diálogos A16.1, A16.2, A16.4, A16.5 e A16.8. */
export function PedidoDoTitularConectada({
	id,
	iniciais: suasIniciais,
	aoRegistrar,
}: {
	id: string
	iniciais: string
	aoRegistrar: () => void
}) {
	const leitura = useLeitura<DetalheLido>(`/hub/admin/pedidos-do-titular/${id}`)
	const [dialogo, setDialogo] = useState<Dialogo>(null)
	const [enviando, setEnviando] = useState(false)
	/** A ação do pedido em curso (`analise`, `reenvio`…): o botão dela gira. */
	const [emCurso, setEmCurso] = useState<string | null>(null)
	const emVoo = useRef(false)
	const [erro, setErro] = useState<string>()
	const [meio, setMeio] = useState<MeioDeConfirmacao | null>(null)
	const [texto, setTexto] = useState('')
	const [motivo, setMotivo] = useState<MotivoDaRecusa | null>(null)
	const [complemento, setComplemento] = useState('')
	const [canal, setCanal] = useState<CanalDaResposta | null>(null)
	const [correcao, setCorrecao] = useState<DadosCorrigiveis | null>(null)

	const navbar = {
		iniciais: suasIniciais,
		acao: { rotulo: 'Registrar pedido', icone: Plus, aoClicar: aoRegistrar },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A16}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const d = leitura.dados
	const p = d.pedido
	const nome = d.titular.nome ?? 'Titular sem nome'
	/** O lead da página de contato (task 75) não tem CPF nem cliente: o WhatsApp o identifica. */
	const doLead = !d.titular.clienteId
	const titular = doLead
		? `${nome}${d.titular.telefone ? ` · WhatsApp ${mascararTelefone(d.titular.telefone)}` : ''}`
		: `${nome} · CPF ${d.titular.cpf ?? '—'}`

	const abrir = (qual: Dialogo) => {
		setErro(undefined)
		setMeio(null)
		setMotivo(null)
		setComplemento('')
		setCanal(null)
		setTexto(qual === 'resposta' ? (d.respostaSugerida ?? '') : '')
		setDialogo(qual)
	}
	const fechar = () => setDialogo(null)

	/**
	 * POST numa ação do pedido; deu certo, fecha o diálogo e relê o detalhe. Uma por vez: a trava é a
	 * ref, porque dois cliques no mesmo tick passariam pelo `enviando` antes de ele mudar — e
	 * "Reenviar resposta" mandaria o e-mail duas vezes (varredura de 28/09).
	 */
	const agir = async <T,>(acao: string, corpo: object = {}): Promise<T | undefined> => {
		if (emVoo.current) return undefined
		emVoo.current = true
		setEmCurso(acao)
		setEnviando(true)
		setErro(undefined)
		try {
			const resposta = await chamarApi<T>(`/titular/pedidos/${p.id}/${acao}`, { metodo: 'POST', corpo })
			await leitura.recarregar()
			setDialogo(null)
			setCorrecao(null)
			return resposta
		} catch (falha) {
			setErro(mensagemDoErroDoPedido(falha))
			return undefined
		} finally {
			emVoo.current = false
			setEmCurso(null)
			setEnviando(false)
		}
	}

	/**
	 * Gerar (ou gerar de novo). Se a cópia antiga não saiu do bucket agora, os links dela ainda valem
	 * até a limpeza diária — e o painel prometeu que deixariam de valer: a tela diz isso.
	 */
	const gerarCopia = async () => {
		const resultado = await agir<{ linksAntigosValendo: boolean }>('copia')
		if (resultado?.linksAntigosValendo) setErro(LINKS_ANTIGOS_VALENDO)
	}

	/**
	 * O reenvio fica no histórico mesmo quando o e-mail não sai: a API responde 200 com `envio`, e é
	 * ele que diz se o titular recebeu. Sem ler, a tela daria sucesso a um link que não chegou.
	 */
	const reenviarLink = async () => {
		const resultado = await agir<{ envio: 'ENVIADO' | 'FALHOU' | 'PENDENTE' }>('copia/reenvio')
		if (resultado && resultado.envio !== 'ENVIADO') setErro(LINK_NAO_CHEGOU)
	}

	const valoresDaCorrecao: DadosCorrigiveis = correcao ?? {
		nome: d.titular.nome ?? '',
		email: d.titular.email ?? '',
		telefone: d.titular.telefone ?? '',
		endereco: d.titular.endereco ?? '',
	}
	/** Só o que mudou vai para a API; campo vazio não apaga dado. */
	const salvarCorrecao = () => {
		const atual = {
			nome: d.titular.nome ?? '',
			email: d.titular.email ?? '',
			telefone: d.titular.telefone ?? '',
			endereco: d.titular.endereco ?? '',
		}
		const mudou = Object.fromEntries(
			(Object.keys(atual) as (keyof DadosCorrigiveis)[])
				.filter(c => valoresDaCorrecao[c].trim() && valoresDaCorrecao[c] !== atual[c])
				.map(c => [c, valoresDaCorrecao[c]]),
		)
		void agir('correcao', mudou)
	}

	/**
	 * "Copiar" pede URLs novas (o histórico grava `LINK_COPIADO`, sem a URL) e põe a do arquivo na
	 * área de transferência; a tela nunca mostra o link.
	 */
	const copiarLink = (arquivo: ArquivoDaCopia) => {
		setEnviando(true)
		setErro(undefined)
		const links = chamarApi<{ pdf: string; zip: string }>(`/titular/pedidos/${p.id}/copia/links`, {
			metodo: 'POST',
			corpo: {},
		})
		/**
		 * O Safari só deixa escrever na área de transferência dentro do clique: depois de um `await`
		 * a permissão acabou. O `ClipboardItem` recebe a promessa do link e a escrita começa aqui,
		 * ainda no clique; onde não há `ClipboardItem`, o `writeText` depois da resposta basta.
		 */
		const escrita =
			typeof ClipboardItem !== 'undefined' && navigator.clipboard.write
				? navigator.clipboard.write([
						new ClipboardItem({
							'text/plain': links.then(l => new Blob([l[arquivo]], { type: 'text/plain' })),
						}),
					])
				: links.then(l => navigator.clipboard.writeText(l[arquivo]))
		void escrita
			.then(() => leitura.recarregar())
			// Se foi a API que recusou (titular com e-mail, cópia vencida), a mensagem é a dela, não a
			// do navegador sobre a área de transferência.
			.catch(falha =>
				links.then(
					() => setErro(mensagemDoErroDoPedido(falha)),
					daApi => setErro(mensagemDoErroDoPedido(daApi)),
				),
			)
			.finally(() => setEnviando(false))
	}

	const acaoCopia = acaoDaCopia(d)
	const painelDaCopia =
		p.tipo === 'COPIA' && (p.estado === 'EM_ANALISE' || p.estado === 'RESPONDIDO') ? (
			<CopiaDosDados
				copia={estadoDaCopia(d.copia)}
				semEmail={!d.titular.email}
				acao={acaoCopia ? { ...acaoCopia, aoClicar: () => void gerarCopia() } : undefined}
				ocupado={enviando && dialogo === null}
				erro={dialogo === null ? erro : undefined}
				respondido={p.estado === 'RESPONDIDO'}
				aoCopiar={copiarLink}
			/>
		) : null

	const ultimaResposta = d.historico.findLast(e => e.tipo === 'RESPONDIDO' || e.tipo === 'RECUSADO')
	const coluna =
		p.estado === 'RESPONDIDO' || p.estado === 'RECUSADO' ? (
			<RespostaEnviada
				subtitulo={`Anexada ao pedido em ${p.encerradoEm ? diaMes(new Date(p.encerradoEm)) : ''} · ${
					p.respostaCanal ? ENTREGA_DA_RESPOSTA[p.respostaCanal] : `para ${d.titular.email ?? ''}`
				}`}
				texto={ultimaResposta?.texto ?? ''}
				falhou={p.respostaEmail === 'FALHOU'}
			/>
		) : p.tipo === 'CORRECAO' && p.estado === 'EM_ANALISE' ? (
			<CorrecaoDeDados
				valores={valoresDaCorrecao}
				soContato={doLead}
				aviso={d.titular.negociacaoAtiva ? quemSeraAvisado(d.titular.situacao) : null}
				salvando={enviando && dialogo === null}
				erro={dialogo === null ? erro : undefined}
				aoMudar={(campo, valor) => setCorrecao({ ...valoresDaCorrecao, [campo]: valor })}
				aoSalvar={salvarCorrecao}
			/>
		) : (
			<DescricaoDoPedido
				subtitulo={`Como chegou por ${CANAL_DO_PEDIDO[p.canal]}, nas palavras dele`}
				descricao={p.descricao}
				nota={
					p.meioConfirmacao
						? undefined
						: 'Confirme a identidade antes de responder: pelo contato cadastrado ou conferindo um documento.'
				}
			/>
		)

	/** As ações do cabeçalho que chamam a API direto: a que está em curso gira, as outras esperam. */
	const direta = (acao: string, rodar: () => void) => ({
		desabilitado: enviando,
		carregando: emCurso === acao,
		aoClicar: rodar,
	})
	const todasAcoes = acoes(d, abrir, () => void agir('reenvio')).map(a =>
		a.rotulo === 'Iniciar análise'
			? { ...a, ...direta('analise', () => void agir('analise')) }
			: a.rotulo === 'Retomar prazo'
				? { ...a, ...direta('retomada', () => void agir('retomada')) }
				: a.rotulo === 'Reenviar link'
					? { ...a, ...direta('copia/reenvio', () => void reenviarLink()) }
					: a.rotulo === 'Reenviar resposta'
						? { ...a, ...direta('reenvio', () => void agir('reenvio')) }
						: a,
	)

	const urgente = p.diasRestantes !== null && p.diasRestantes <= URGENTE_EM_DIAS

	return (
		<PedidoDoTitular
			iniciais={suasIniciais}
			aoRegistrar={aoRegistrar}
			titular={{ iniciais: iniciais(nome) }}
			titulo={`${TITULO_DO_PEDIDO[p.tipo]} · ${nome}`}
			situacao={situacao(d)}
			dados={[
				`Recebido em ${diaMes(p.recebidoEm)} por ${CANAL_DO_PEDIDO[p.canal]}`,
				`registrado por ${p.registradoPor ?? '—'}`,
				p.meioConfirmacao ? IDENTIDADE_POR_EXTENSO[p.meioConfirmacao] : 'identidade ainda não conferida',
			].join('  ·  ')}
			acoes={todasAcoes}
			pedido={[
				{ rotulo: 'Tipo', valor: TIPO_DO_PEDIDO[p.tipo] },
				{ rotulo: 'Canal', valor: CANAL_DO_PEDIDO[p.canal] },
				{
					rotulo: 'Identidade',
					valor: p.meioConfirmacao ? MEIO_DE_CONFIRMACAO[p.meioConfirmacao] : 'Não conferida',
					tom: p.meioConfirmacao ? undefined : 'apagado',
				},
				{ rotulo: 'Recebido em', valor: data(p.recebidoEm) },
				{ rotulo: 'Prazo', valor: data(p.venceEm), tom: urgente ? 'danger' : undefined },
				{ rotulo: 'Titular', valor: titularNaA16(d.titular) },
			]}
			situacaoDoTitular={situacaoDoTitular(d.titular.situacao)}
			hrefDoCliente={d.titular.clienteId ? `/dwhub/clientes/${d.titular.clienteId}` : null}
			historico={historico(d)}
			aoComentar={() => abrir('comentario')}
			dialogo={
				dialogo === 'identidade' ? (
					<ConfirmarIdentidade
						titular={titular}
						meio={meio}
						confirmando={enviando}
						erro={erro}
						aoEscolher={setMeio}
						aoCancelar={fechar}
						aoConfirmar={() => void agir('identidade', { meio })}
					/>
				) : dialogo === 'pausa' ? (
					<PausarPedido
						titular={titular}
						texto={texto}
						aviso={`Hoje ${p.diasRestantes === 1 ? 'falta 1 dia' : `faltam ${p.diasRestantes ?? 0} dias`}. Ao retomar, o vencimento anda o tempo em que o pedido ficou parado.`}
						pausando={enviando}
						erro={erro}
						aoEscrever={setTexto}
						aoCancelar={fechar}
						aoPausar={() => void agir('pausa', { texto })}
					/>
				) : dialogo === 'resposta' ? (
					<ResponderPedido
						titular={titular}
						email={d.titular.email}
						texto={texto}
						canal={canal}
						enviando={enviando}
						erro={erro}
						aoEscrever={setTexto}
						aoEscolherCanal={setCanal}
						aoCancelar={fechar}
						aoEnviar={() => void agir('resposta', { texto, ...(canal ? { canal } : {}) })}
					/>
				) : dialogo === 'recusa' ? (
					<RecusarPedido
						titular={titular}
						motivo={motivo}
						complemento={complemento}
						texto={texto}
						soIdentidade={!p.meioConfirmacao}
						semEmail={!d.titular.email}
						canal={canal}
						aoEscolherCanal={setCanal}
						recusando={enviando}
						erro={erro}
						aoEscolher={setMotivo}
						aoComplementar={setComplemento}
						aoEscrever={setTexto}
						aoCancelar={fechar}
						aoRecusar={() =>
							void agir('recusa', {
								motivo,
								complemento,
								texto,
								...(canal ? { canal } : {}),
							})
						}
					/>
				) : dialogo === 'comentario' ? (
					<ComentarPedido
						titular={titular}
						texto={texto}
						comentando={enviando}
						erro={erro}
						aoEscrever={setTexto}
						aoCancelar={fechar}
						aoComentar={() => void agir('comentarios', { texto })}
					/>
				) : null
			}
		>
			{coluna}
			{painelDaCopia}
		</PedidoDoTitular>
	)
}
