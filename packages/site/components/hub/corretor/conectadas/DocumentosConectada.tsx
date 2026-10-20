'use client'

import { Paperclip } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
	type AvisoDoAnexo,
	avisoDaLeitura,
	dicaDoAnexar,
	enviarAnexo,
	erroDoArquivo,
	mensagemDoAnexo,
	notaDoAnexo,
	SEM_NEGOCIACAO_PARA_ANEXAR,
	textoDoAviso,
	tiposParaAnexar,
} from '@/lib/hub/anexo'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import {
	cancelarPedidoEAtualizar,
	chaveDaVaga,
	corpoDoPersonalizado,
	detalheDoPedido,
	encerraOCancelamento,
	encerrarCancelamentoRecusado,
	enviarDocumentoPersonalizado,
	mensagemDoCancelamento,
	mensagemDoPersonalizado,
	semPedidoCancelado,
	vagaDaChave,
} from '@/lib/hub/documentoPersonalizado'
import { achatarLevas, chaveDaLinha, resumoDaB09, seloDoAcesso } from '@/lib/hub/documentosPorLeva'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { type EstadoCivil, ehEstadoCivil, rotuloDoEstadoCivil, textoDaCertidao } from '@/lib/hub/estadoCivil'
import { diaMes } from '@/lib/hub/formatar'
import { type EventoDoHistoricoLido, montarHistoricoDosDocumentos } from '@/lib/hub/historicoDosDocumentos'
import { AVISO_DO_PEDIDO_DE_ACESSO, mensagemDoPedidoDeAcesso } from '@/lib/hub/pedidoDeAcesso'
import { usePerfil } from '@/lib/hub/perfil'
import {
	corpoDaRenda,
	mascararDinheiro,
	type RendaDeclarada,
	rotuloDaRenda,
	type TipoRenda,
	textoDaPrimeiraLeva,
	valorDaRendaNoCampo,
} from '@/lib/hub/rendaDeclarada'
import { mensagemDaRenda, mensagemDoEstadoCivil } from '@/lib/hub/rendaDoCliente'
import { useAcao } from '@/lib/hub/useAcao'
import { DialogoDeCancelarPedido } from '../../DialogoDeCancelarPedido'
import { DialogoDoDocumentoPersonalizado } from '../../DialogoDoDocumentoPersonalizado'
import { EstadoDaTela, EstadoNaAba } from '../../EstadoDaTela'
import { DialogoDoDocumento } from '../../Visualizador'
import { DialogoDeEstadoCivil } from '../DialogoDeEstadoCivil'
import { DialogoDeRenda } from '../DialogoDeRenda'
import type { AnexoAberto, DocumentoNaChecklist, SituacaoNaChecklist } from '../Documentos'
import { DocumentosDoCliente } from '../Documentos'
import { NAVBAR_DO_CORRETOR } from './navbar'

type Tipo =
	| 'RG_CPF'
	| 'COMPROVANTE_RENDA'
	| 'COMPROVANTE_RESIDENCIA'
	| 'CERTIDAO_ESTADO_CIVIL'
	| 'CERTIDAO_NASCIMENTO'
	| 'EXTRATO_BANCARIO'
	| 'CONTRACHEQUE'
	| 'CARTEIRA_TRABALHO'
	| 'IMPOSTO_RENDA'
	| 'FGTS'
	| 'PERSONALIZADO'

/** Como cada tipo aparece na tela; os nomes vêm do pen. */
const NOME: Record<Tipo, string> = {
	RG_CPF: 'Documento de identidade (RG, CPF ou carteira de motorista)',
	COMPROVANTE_RENDA: 'Comprovante de renda',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
	CERTIDAO_ESTADO_CIVIL: 'Certidão de estado civil',
	CERTIDAO_NASCIMENTO: 'Certidão de nascimento',
	EXTRATO_BANCARIO: 'Extrato bancário',
	CONTRACHEQUE: 'Contracheque',
	CARTEIRA_TRABALHO: 'Carteira de trabalho',
	IMPOSTO_RENDA: 'Imposto de renda',
	FGTS: 'FGTS',
	/** Task 89: a linha usa o nome da vaga; este é o de quando ele não está à mão (o histórico). */
	PERSONALIZADO: 'Documento personalizado',
}

interface Resumo {
	id: string
	negociacaoId: string | null
	situacao: 'ENVIANDO' | 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO' | 'ABANDONADO'
	nomeArquivo: string
	origem: 'APP' | 'HUB'
	/** O nome de quem revisou; `revisadoPor`, o id, não vai para a tela. */
	revisadoPorNome: string | null
	/** Quem anexou pelo Hub, id e nome (segunda review da #201); a API de antes não manda o nome. */
	anexadoPor?: string | null
	anexadoPorNome?: string | null
	revisadoEm: Date | null
	motivoDevolucao: string | null
	enviadoEm: Date
}

type Acesso =
	| { alcanca: true; porque: string }
	| { alcanca: false; porque: 'PRAZO_EXPIRADO' | 'FORA_DE_ESCOPO' }

/** O que `GET /clientes/:id/documentos` devolve (ListarDocumentosDoClienteOutputSchema, na API). */
interface ItemLido {
	tipo: Tipo
	documento: Resumo | null
	acesso: Acesso | null
	/** Até quando o acesso do corretor vai, gravado no encerramento da negociação; nulo se aberta. */
	acessoTerminaEm: Date | null
}

/**
 * A vaga de um documento personalizado (task 89): o pedido com nome e descrição e o arquivo dela, com o
 * acesso das outras linhas. `documento` nulo é o pedido pendente.
 */
interface VagaLida extends Omit<ItemLido, 'tipo'> {
	id: string
	nome: string
	descricao: string
	negociacaoId: string
	pedidoPorNome: string | null
	pedidoEm: Date
	/** Task 97: quem lê pode cancelar o pedido (pediu, ou é o Gerente, e nada foi anexado); a API de antes não manda. */
	podeCancelar?: boolean
}

interface DocumentosLidos {
	cliente: { id: string; nome: string }
	/** As duas levas (spec 2026-09-28); a tela ainda as mostra numa lista só (`achatarLevas`). */
	levas: { leva: 'PRIMEIRA' | 'SEGUNDA'; itens: ItemLido[]; aprovados: number; exigidos: number }[]
	/** Documentos de tipo que a regra não pede a este cliente: aparecem, não contam. */
	outros: ItemLido[]
	/** Os documentos personalizados (task 89); a API de antes não manda. */
	personalizados?: VagaLida[]
	/** O tamanho máximo por arquivo que vale agora, em MB (G05). */
	limiteDeArquivoMb: number
	/** A negociação ativa do cliente, onde o anexo pendura (fase 1E, decisão 4). */
	negociacaoAtivaId: string | null
	/** Se a negociação ativa já tem correspondente: só então o anexo avisa alguém. */
	correspondenteNaNegociacao: boolean
	/** Quem o anexo avisa (task 48); a API de antes não manda, e vale `correspondenteNaNegociacao`. */
	avisoDoAnexo?: AvisoDoAnexo
	/** Completo, para o WhatsApp. */
	telefone: string | null
	/** Nula enquanto ninguém declarou: a sinalização recusa com `RENDA_NAO_DECLARADA`. */
	renda: RendaDeclarada | null
	/** Task 105: nulo enquanto ninguém declarou (o envio ao banco recusa); a API de antes não manda. */
	estadoCivil?: string | null
}

/**
 * Se o documento da linha não conta para a negociação ativa: preso no envio, ou de outra
 * negociação. O do onboarding (sem negociação) conta, como na sinalização.
 */
function naoValeParaAtiva(d: NonNullable<ItemLido['documento']>, ativa: string): boolean {
	if (d.situacao === 'ENVIANDO') return true
	return (
		d.negociacaoId !== null &&
		d.negociacaoId !== ativa &&
		d.situacao !== 'DEVOLVIDO' &&
		d.situacao !== 'ABANDONADO'
	)
}

/** A situação da linha: quem manda é o acesso, depois a situação do documento. */
function situacaoDaLinha(item: ItemLido): SituacaoNaChecklist {
	if (item.acesso && !item.acesso.alcanca) return 'SEM_ACESSO'
	if (!item.documento) return 'PENDENTE'
	if (item.documento.situacao === 'APROVADO') return 'APROVADO'
	if (item.documento.situacao === 'DEVOLVIDO') return 'CORRIGIR'
	// Recolhido pela varredura: ninguém olhou, então é pendente de novo — não "corrigir".
	if (item.documento.situacao === 'ABANDONADO') return 'PENDENTE'
	return 'EM_REVISAO'
}

/**
 * Quem anexou, como a linha diz: "por você" para quem lê, o nome para os outros (o corretor ou o Gerente). A
 * API de antes não manda o nome: o corretor segue com o "por você" de sempre, e o Gerente lê "no Hub".
 */
function quemAnexou(d: Resumo, somenteLeitura: boolean, euId: string | null): string {
	if (d.anexadoPor && euId && d.anexadoPor === euId) return 'por você'
	if (d.anexadoPorNome) return `por ${d.anexadoPorNome}`
	return somenteLeitura ? 'no Hub' : 'por você'
}

/**
 * A frase sob o nome do tipo, na forma do pen. Para o Gerente (`somenteLeitura`), sem o "você" e sem o
 * "anexe de novo" (a ação dele é a da linha).
 */
export function detalheDaLinha(item: ItemLido, somenteLeitura = false, euId: string | null = null): string {
	if (item.acesso && !item.acesso.alcanca)
		return item.acesso.porque === 'PRAZO_EXPIRADO'
			? `Negociação anterior encerrada · acesso expirou${item.acessoTerminaEm ? ` em ${diaMes(item.acessoTerminaEm)}` : ''}`
			: 'Este documento é de outra negociação'
	if (!item.documento) return 'Aguardando envio do cliente'
	const d = item.documento
	if (d.situacao === 'ABANDONADO')
		return somenteLeitura
			? 'O envio anterior não foi concluído'
			: 'O envio anterior não foi concluído · anexe de novo'
	const origem =
		d.origem === 'APP'
			? 'Enviado no app'
			: `Recebido por WhatsApp · anexado ${quemAnexou(d, somenteLeitura, euId)}`
	if (d.situacao === 'DEVOLVIDO')
		return `Devolvido: ${d.motivoDevolucao ?? (somenteLeitura ? 'o corretor pede um novo ao cliente' : 'peça um novo ao cliente')}`
	if (d.situacao === 'APROVADO')
		return `${origem} · aprovado${d.revisadoPorNome ? ` por ${d.revisadoPorNome}` : ''}${d.revisadoEm ? ` em ${diaMes(d.revisadoEm)}` : ''}`
	return `${origem} em ${diaMes(d.enviadoEm)} · aguardando o correspondente`
}

const ACAO: Record<SituacaoNaChecklist, string> = {
	APROVADO: 'Abrir',
	EM_REVISAO: 'Abrir',
	CORRIGIR: 'Anexar',
	PENDENTE: 'Anexar',
	SEM_ACESSO: 'Pedir acesso ao Gerente',
}

/**
 * A linha na visão do Gerente: a mesma situação; abre o documento que existe e que o envio concluiu
 * (`GET /documentos/:id/arquivo` aceita o Gerente), e anexa o que falta, só com negociação viva, que é
 * onde a API deixa o Gerente anexar (alterações de 01/10). Pedir acesso e a renda seguem do corretor.
 */
export function linhaDoGerente(
	item: ItemLido,
	indice: number,
	ativa: string | null,
	euId: string | null = null,
): DocumentoNaChecklist {
	const d = item.documento
	const deOutra = ativa && d && naoValeParaAtiva(d, ativa)
	const situacao = deOutra ? 'PENDENTE' : situacaoDaLinha(item)
	/**
	 * O que pede anexo: a vaga vazia ou devolvida, e o envio que não terminou. O documento de outra negociação
	 * é histórico e segue abrindo: a vaga da negociação ativa vem na própria linha (segunda review da #201).
	 */
	const falta =
		d?.situacao === 'ENVIANDO' || (!deOutra && (situacao === 'PENDENTE' || situacao === 'CORRIGIR'))
	return {
		chave: chaveDaLinha(item, indice),
		tipo: item.tipo,
		nome: NOME[item.tipo],
		detalhe: !deOutra
			? detalheDaLinha(item, true, euId)
			: d.situacao === 'ENVIANDO'
				? 'O envio anterior não terminou'
				: 'O que existe é de outra negociação',
		situacao,
		acao:
			falta && ativa
				? 'Anexar'
				: d && d.situacao !== 'ENVIANDO' && item.acesso?.alcanca
					? 'Abrir'
					: undefined,
	}
}

/**
 * A linha de um documento personalizado (task 89), depois das levas. Pendente, diz o que pedir, quem
 * pediu e quando, e oferece anexar na negociação ativa; com arquivo, é a linha de sempre, com o nome da
 * vaga no lugar do tipo. A chave da linha é a da vaga (`chaveDaVaga`), e é ela que o anexo escolhe.
 */
export function linhaDaVaga(
	vaga: VagaLida,
	ativa: string | null,
	somenteLeitura = false,
	euId: string | null = null,
): DocumentoNaChecklist {
	const item: ItemLido = {
		tipo: 'PERSONALIZADO',
		documento: vaga.documento,
		acesso: vaga.acesso,
		acessoTerminaEm: vaga.acessoTerminaEm,
	}
	const chave = chaveDaVaga(vaga.id)
	const d = vaga.documento
	const situacao = d?.situacao === 'ENVIANDO' ? 'PENDENTE' : situacaoDaLinha(item)
	const naAtiva = ativa !== null && vaga.negociacaoId === ativa
	const falta = situacao === 'PENDENTE' || situacao === 'CORRIGIR'
	const acao =
		falta && naAtiva
			? 'Anexar'
			: d && d.situacao !== 'ENVIANDO' && vaga.acesso?.alcanca
				? 'Abrir'
				: !somenteLeitura && situacao === 'SEM_ACESSO'
					? 'Pedir acesso ao Gerente'
					: undefined
	return {
		chave,
		tipo: chave,
		nome: vaga.nome,
		detalhe:
			!d || d.situacao === 'ENVIANDO' ? detalheDoPedido(vaga) : detalheDaLinha(item, somenteLeitura, euId),
		situacao,
		acao,
		acaoSecundaria: vaga.podeCancelar ? 'Cancelar pedido' : undefined,
	}
}

/** B09 ligada à API. Com `somenteLeitura`, a aba Documentos do cliente na visão do Gerente (D05). */
export function DocumentosConectada({
	iniciais,
	clienteId,
	embutido = false,
	somenteLeitura = false,
	aoMudar,
	abrirAnexo = false,
	aoAtenderAnexo,
	pedirRenda = false,
	aoAtenderRenda,
	pedirEstadoCivil = false,
	aoAtenderEstadoCivil,
}: {
	iniciais: string
	clienteId: string
	/** Dentro da aba Documentos do cliente (B16): sem moldura de página. */
	embutido?: boolean
	/** O Gerente: abre e anexa (alterações de 01/10), sem pedir acesso nem declarar a renda. */
	somenteLeitura?: boolean
	/** Avisa a tela do cliente que um documento entrou, para ela reler o próximo passo. */
	aoMudar?: () => void
	/**
	 * O "Anexar documentos" do próximo passo do cliente (B16) pediu o modal: ele abre para escolher o
	 * tipo assim que a leitura estiver pronta, e `aoAtenderAnexo` avisa que o pedido foi atendido.
	 */
	abrirAnexo?: boolean
	aoAtenderAnexo?: () => void
	/** O "Declarar renda" do próximo passo (B16): o diálogo de renda abre assim que a leitura chegar. */
	pedirRenda?: boolean
	aoAtenderRenda?: () => void
	/** O "Declarar estado civil" do próximo passo (B16, task 105), como o da renda. */
	pedirEstadoCivil?: boolean
	aoAtenderEstadoCivil?: () => void
}) {
	/** O modal aberto: o tipo fixo da linha (ou nenhum, para escolher) e o escolhido. */
	/** O tipo, ou a chave da vaga personalizada (`chaveDaVaga`, task 89). */
	const [anexo, setAnexo] = useState<{ fixo: string | null; escolhido: string | null } | null>(null)
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	/** O pedido do próximo passo, aceito: o modal abre na próxima renderização, com os tipos lidos. */
	const [querAbrir, setQuerAbrir] = useState(false)
	/** O pedido de declarar a renda, aceito: o diálogo abre na próxima renderização, com a renda lida. */
	const [querRenda, setQuerRenda] = useState(false)
	/** O pedido de declarar o estado civil (task 105), como o da renda. */
	const [querEstadoCivil, setQuerEstadoCivil] = useState(false)
	const [arquivo, setArquivo] = useState<File | null>(null)
	const [anexando, setAnexando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	/** O documento aberto no visualizador, por cima da B09. */
	const [aberto, setAberto] = useState<{ id: string; titulo: string; nomeArquivo: string } | null>(null)
	/** Trava o segundo clique no mesmo instante: o estado `enviando` só chega na próxima renderização. */
	const outroEmVoo = useRef(false)
	/** O "Documento fora da lista" (task 89): pedido sem arquivo, ou anexo com ele. */
	const [outro, setOutro] = useState<{
		nome: string
		descricao: string
		arquivo: File | null
		/** A vaga que uma tentativa com arquivo já abriu: a seguinte anexa nela (review da #222). */
		vagaId?: string
		enviando?: boolean
		erro?: string
	} | null>(null)
	/** O diálogo de renda: aberto com o que já foi declarado, para trocar. */
	const [renda, setRenda] = useState<{
		tipo: TipoRenda | ''
		valor: string
		erro?: string
		salvando?: boolean
	} | null>(null)
	/** O `PUT` da renda e o do estado civil em voo: o segundo clique no mesmo tique não manda outro. */
	const declaracaoEmVoo = useRef(false)
	/** O diálogo de estado civil (task 105), no molde do de renda. */
	const [estadoCivil, setEstadoCivil] = useState<{
		estado: EstadoCivil | ''
		erro?: string
		salvando?: boolean
	} | null>(null)

	const leitura = useLeitura<DocumentosLidos>(`/clientes/${clienteId}/documentos`)
	const euId = usePerfil().perfil?.id ?? null
	/** O "Ver histórico" (task 14): a leitura só vai à API com o histórico aberto. */
	const [historicoAberto, setHistoricoAberto] = useState(false)
	/** O "Cancelar pedido" do personalizado (task 97): a vaga em confirmação, e a resposta da API. */
	const [cancelando, setCancelando] = useState<{
		id: string
		nome: string
		enviando?: boolean
		erro?: string
	} | null>(null)
	/** Trava o segundo clique no mesmo instante: o `enviando` só chega na próxima renderização. */
	const cancelamentoEmVoo = useRef(false)
	const leituraDoHistorico = useLeitura<{ eventos: EventoDoHistoricoLido[]; foraDoAlcance: number }>(
		historicoAberto ? `/clientes/${clienteId}/documentos/historico` : null,
	)
	/**
	 * Reaberto com o histórico já no cache, relê (review da #150): abrir um documento grava o "Aberto"
	 * por um GET (`/documentos/:id/arquivo`), que não invalida o cache, e dentro da validade de 60 s a
	 * linha do tempo voltava sem o acesso que o corretor acabou de fazer. Sem cache, não: a leitura já
	 * vai à API ao abrir, e reler repetiria o GET. É o `recarregar` do Hub, que fura a deduplicação.
	 */
	const { recarregar: relerHistorico } = leituraDoHistorico
	const historicoEmCache = useRef(false)
	historicoEmCache.current = leituraDoHistorico.estado === 'pronta'
	useEffect(() => {
		if (historicoAberto && historicoEmCache.current) void relerHistorico()
	}, [historicoAberto, relerHistorico])
	const sumirAviso = useCallback(() => setAviso(null), [])
	/** "Pedir acesso ao Gerente": um pedido por clique, com o anel no link e o erro visível. */
	const pedido = useAcao(mensagemDoPedidoDeAcesso)
	const pronta = leitura.estado === 'pronta'

	useEffect(() => {
		if (!abrirAnexo || !pronta || somenteLeitura) return
		setQuerAbrir(true)
		aoAtenderAnexo?.()
	}, [abrirAnexo, pronta, aoAtenderAnexo, somenteLeitura])
	useEffect(() => {
		if (!pedirRenda || !pronta || somenteLeitura) return
		setQuerRenda(true)
		aoAtenderRenda?.()
	}, [pedirRenda, pronta, aoAtenderRenda, somenteLeitura])
	useEffect(() => {
		if (!pedirEstadoCivil || !pronta || somenteLeitura) return
		setQuerEstadoCivil(true)
		aoAtenderEstadoCivil?.()
	}, [pedirEstadoCivil, pronta, aoAtenderEstadoCivil, somenteLeitura])
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Anexar documento', icone: Paperclip },
	}
	if (leitura.estado !== 'pronta')
		return embutido ? (
			<EstadoNaAba erro={leitura.estado === 'erro' ? leitura.erro : undefined} />
		) : (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.B09}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { cliente, limiteDeArquivoMb, negociacaoAtivaId, telefone } = leitura.dados
	const quemAvisa = avisoDaLeitura(leitura.dados)
	const declarada = leitura.dados.renda

	const abrirRenda = () =>
		setRenda({
			tipo: declarada?.tipo ?? '',
			valor: declarada?.valorMensalCentavos ? valorDaRendaNoCampo(declarada.valorMensalCentavos) : '',
		})

	/** `PUT /clientes/:id/renda` e recarrega: a B09 conta as vagas de novo com a renda nova. */
	const salvarRenda = async () => {
		if (!renda || declaracaoEmVoo.current) return
		const pedido = corpoDaRenda(renda.tipo, renda.valor)
		if ('erro' in pedido) {
			setRenda({ ...renda, erro: pedido.erro })
			return
		}
		declaracaoEmVoo.current = true
		setRenda({ ...renda, erro: undefined, salvando: true })
		try {
			await chamarApi(`/clientes/${clienteId}/renda`, { metodo: 'PUT', corpo: pedido.corpo })
			// fecha com a renda nova já na tela
			await leitura.recarregar()
			setRenda(null)
		} catch (e) {
			// task 48: o 403 e a sessão com o texto deles; task 101 (A9): o cliente que saiu da carteira
			setRenda({ ...renda, salvando: false, erro: mensagemDaRenda(e) })
		} finally {
			declaracaoEmVoo.current = false
		}
	}
	const estadoDeclarado = leitura.dados.estadoCivil
	const abrirEstadoCivil = () =>
		setEstadoCivil({ estado: estadoDeclarado && ehEstadoCivil(estadoDeclarado) ? estadoDeclarado : '' })

	/** `PUT /clientes/:id/estado-civil` e recarrega: a segunda leva pede a certidão nova (task 105). */
	const salvarEstadoCivil = async () => {
		if (!estadoCivil?.estado || declaracaoEmVoo.current) return
		declaracaoEmVoo.current = true
		setEstadoCivil({ ...estadoCivil, erro: undefined, salvando: true })
		try {
			await chamarApi(`/clientes/${clienteId}/estado-civil`, {
				metodo: 'PUT',
				corpo: { estadoCivil: estadoCivil.estado },
			})
			// fecha com o estado civil novo já na tela
			await leitura.recarregar()
			setEstadoCivil(null)
		} catch (e) {
			setEstadoCivil({ ...estadoCivil, salvando: false, erro: mensagemDoEstadoCivil(e) })
		} finally {
			declaracaoEmVoo.current = false
		}
	}
	// A API já manda os de fora das vagas como quem lê os vê: o corretor não recebe a negociação
	// anterior repetindo a vaga vazia (item 28). É a mesma regra da contagem da aba (task 54).
	const { itens, aprovados, exigidos } = achatarLevas(leitura.dados)
	/** A negociação de onde o anexo pendura: a mesma dos documentos que já existem. */
	const negociacaoId = itens.find(i => i.documento?.negociacaoId)?.documento?.negociacaoId ?? null

	const vagas = leitura.dados.personalizados ?? []
	const vagaDa = (chave: string | null | undefined) => {
		const id = vagaDaChave(chave)
		return id ? (vagas.find(v => v.id === id) ?? null) : null
	}
	/** O nome do que o anexo escolheu: o da vaga personalizada, ou o do tipo. */
	const nomeDe = (valor: string) => vagaDa(valor)?.nome ?? NOME[valor as Tipo] ?? valor

	const documentos: DocumentoNaChecklist[] = itens.map((item, indice) => {
		if (somenteLeitura) return linhaDoGerente(item, indice, negociacaoAtivaId, euId)
		/**
		 * O documento da linha não vale para a negociação ativa — é de outra negociação, ou o envio
		 * não terminou: a linha oferece anexar para esta (review do Codex na #103; o B08 manda para cá
		 * justamente quando falta).
		 */
		if (negociacaoAtivaId && item.documento && naoValeParaAtiva(item.documento, negociacaoAtivaId)) {
			return {
				chave: chaveDaLinha(item, indice),
				tipo: item.tipo,
				nome: NOME[item.tipo],
				detalhe:
					item.documento.situacao === 'ENVIANDO'
						? 'O envio anterior não terminou · anexe de novo'
						: 'O que existe é de outra negociação · anexe para esta',
				situacao: 'PENDENTE' as const,
				acao: 'Anexar',
			}
		}
		const situacao = situacaoDaLinha(item)
		const acao = ACAO[situacao]
		/** "Pedir ao admin" sem negociação para ancorar o pedido: a linha desliga em vez de calar. */
		const semAlvo = acao === 'Pedir acesso ao Gerente' && !(item.documento?.negociacaoId ?? negociacaoId)
		/** "Anexar" sem negociação ativa: o modal não teria onde pendurar o anexo. */
		const semOndeAnexar = acao === 'Anexar' && !negociacaoAtivaId
		return {
			chave: chaveDaLinha(item, indice),
			tipo: item.tipo,
			nome: NOME[item.tipo],
			detalhe: detalheDaLinha(item, false, euId),
			situacao,
			acao,
			dica: semAlvo
				? 'Sem negociação ativa, não há acesso a pedir'
				: semOndeAnexar
					? SEM_NEGOCIACAO_PARA_ANEXAR
					: undefined,
		}
	})

	documentos.push(...vagas.map(v => linhaDaVaga(v, negociacaoAtivaId, somenteLeitura, euId)))

	const tipos = tiposParaAnexar(documentos)
	const dica = dicaDoAnexar(Boolean(negociacaoAtivaId), tipos)

	/** Abre o modal: da linha, com o tipo fixo; sem tipo, para escolher (com um só, já escolhido). */
	const abrirOAnexo = (tipo?: string) => {
		if (dica) return
		const unico = tipos.length === 1 ? (tipos[0]?.valor ?? null) : null
		setArquivo(null)
		setErro(undefined)
		setAnexo({ fixo: tipo ?? null, escolhido: tipo ?? unico })
	}
	if (querAbrir) {
		setQuerAbrir(false)
		abrirOAnexo()
	}
	if (querRenda) {
		setQuerRenda(false)
		abrirRenda()
	}
	if (querEstadoCivil) {
		setQuerEstadoCivil(false)
		abrirEstadoCivil()
	}
	const anexoAberto: AnexoAberto | null = anexo
		? {
				fixo: anexo.fixo ? { valor: anexo.fixo, nome: nomeDe(anexo.fixo) } : null,
				tipos,
				escolhido: anexo.escolhido,
				nota: notaDoAnexo(quemAvisa),
			}
		: null

	const agir = async (chave: string, acao: string) => {
		const vaga = vagaDa(chave)
		if (vaga) return agirNaVaga(vaga, chave, acao)
		const item = itens.find((i, indice) => chaveDaLinha(i, indice) === chave)
		if (!item) return
		const tipo = item.tipo
		if (acao === 'Abrir' && item?.documento) {
			setAberto({ id: item.documento.id, titulo: NOME[item.tipo], nomeArquivo: item.documento.nomeArquivo })
			return
		}
		if (somenteLeitura && acao !== 'Anexar') return
		if (acao === 'Pedir acesso ao Gerente') {
			const alvo = item?.documento?.negociacaoId ?? negociacaoId
			if (!alvo) return
			const pediu = await pedido.executar(chave, async () => {
				await chamarApi(`/negociacoes/${alvo}/liberacao-de-acesso`, {
					metodo: 'POST',
					corpo: { motivo: `Preciso rever ${NOME[item?.tipo ?? 'RG_CPF']} deste cliente.` },
				})
				await leitura.recarregar()
			})
			if (pediu) setAviso({ texto: AVISO_DO_PEDIDO_DE_ACESSO, chave: Date.now() })
			return
		}
		if (acao === 'Anexar') abrirOAnexo(tipo)
	}

	/**
	 * Cancela o pedido confirmado (task 97). Fecha o diálogo só depois de reler, para a linha não piscar ainda
	 * na lista; a recusa que diz que a tela está velha (já tem arquivo, sumiu) também fecha e relê.
	 */
	const confirmarCancelamento = async () => {
		if (!cancelando || cancelando.enviando || cancelamentoEmVoo.current) return
		cancelamentoEmVoo.current = true
		setCancelando({ ...cancelando, enviando: true, erro: undefined })
		try {
			await cancelarPedidoEAtualizar(cancelando, {
				removerDaLista: id => leitura.atualizarCache(dados => semPedidoCancelado(dados, id)),
				recarregar: leitura.recarregarComResultado,
				fechar: () => setCancelando(null),
				avisar: texto => setAviso({ texto, chave: Date.now() }),
			})
		} catch (falha) {
			if (encerraOCancelamento(falha)) {
				await encerrarCancelamentoRecusado(falha, {
					recarregar: leitura.recarregarComResultado,
					fechar: () => setCancelando(null),
					avisar: texto => setAviso({ texto, chave: Date.now() }),
				})
				return
			}
			setCancelando({ ...cancelando, enviando: false, erro: mensagemDoCancelamento(falha) })
		} finally {
			cancelamentoEmVoo.current = false
		}
	}

	/** A linha de um documento personalizado (task 89): abre o arquivo, anexa na vaga ou pede o acesso. */
	const agirNaVaga = async (vaga: VagaLida, chave: string, acao: string) => {
		if (acao === 'Abrir' && vaga.documento) {
			setAberto({ id: vaga.documento.id, titulo: vaga.nome, nomeArquivo: vaga.documento.nomeArquivo })
			return
		}
		if (acao === 'Anexar') return abrirOAnexo(chave)
		// a API só manda `podeCancelar` a quem pediu e ao Gerente, e só sem arquivo (task 97)
		if (acao === 'Cancelar pedido' && vaga.podeCancelar)
			return setCancelando({ id: vaga.id, nome: vaga.nome })
		if (acao === 'Pedir acesso ao Gerente' && !somenteLeitura) {
			const pediu = await pedido.executar(chave, async () => {
				await chamarApi(`/negociacoes/${vaga.negociacaoId}/liberacao-de-acesso`, {
					metodo: 'POST',
					corpo: { motivo: `Preciso rever ${vaga.nome} deste cliente.` },
				})
				await leitura.recarregar()
			})
			if (pediu) setAviso({ texto: AVISO_DO_PEDIDO_DE_ACESSO, chave: Date.now() })
		}
	}

	/**
	 * O "Documento fora da lista" (task 89): sem arquivo, `POST /negociacoes/:id/documentos-personalizados`
	 * abre o pedido; com arquivo, o anexo do personalizado abre a vaga e o envio juntos, nos mesmos dois
	 * passos do anexo comum.
	 */
	const enviarOutro = async () => {
		if (!outro || outro.enviando || !negociacaoAtivaId || outroEmVoo.current) return
		const corpo = corpoDoPersonalizado(outro)
		const comArquivo = outro.arquivo
		if (comArquivo) {
			const invalido = erroDoArquivo(comArquivo, limiteDeArquivoMb)
			if (invalido) return setOutro({ ...outro, erro: invalido })
		}
		setOutro({ ...outro, enviando: true, erro: undefined })
		outroEmVoo.current = true
		try {
			await enviarDocumentoPersonalizado({
				negociacaoId: negociacaoAtivaId,
				pedido: corpo,
				arquivo: comArquivo,
				vagaId: outro.vagaId,
				aoAbrirVaga: vagaId => setOutro(atual => atual && { ...atual, vagaId }),
			})
			await leitura.recarregar()
			setOutro(null)
			setAviso({
				texto: comArquivo
					? textoDoAviso(corpo.nome, quemAvisa)
					: `Pedido registrado: ${corpo.nome}. Fica pendente na lista até alguém anexar.`,
				chave: Date.now(),
			})
			aoMudar?.()
		} catch (e) {
			const atualizada =
				e instanceof ErroDaApi && e.codigo === 'ARQUIVO_ACIMA_DO_LIMITE'
					? await leitura.recarregarComResultado().catch(() => false)
					: false
			setOutro(atual => atual && { ...atual, enviando: false, erro: mensagemDoPersonalizado(e, atualizada) })
		} finally {
			outroEmVoo.current = false
		}
	}

	/**
	 * O anexo tem dois passos porque o arquivo vai direto ao storage: `IniciarAnexo` devolve a URL
	 * assinada, o navegador envia, e só então `ConfirmarAnexo` abre o documento para revisão.
	 */
	const anexar = async () => {
		const tipoEscolhido = anexo?.escolhido
		if (!arquivo || !tipoEscolhido || anexando) return
		/**
		 * O anexo pendura na negociação ativa, que a leitura diz — e não na dos documentos que já
		 * existem: a correção do onboarding volta anexada na negociação, e o cliente que só tem
		 * documentos do onboarding não tem nenhum com negociação.
		 */
		if (!negociacaoAtivaId) {
			setErro(SEM_NEGOCIACAO_PARA_ANEXAR)
			return
		}
		/** Formato e limite da G05 recusam aqui, antes de subir nada: a API e o bucket recusariam do mesmo jeito. */
		const invalido = erroDoArquivo(arquivo, limiteDeArquivoMb)
		if (invalido) {
			setErro(invalido)
			return
		}
		setAnexando(true)
		setErro(undefined)
		/** A vaga personalizada (task 89) anexa pela rota dela, na negociação da vaga. */
		const vaga = vagaDa(tipoEscolhido)
		try {
			await enviarAnexo({
				iniciar: () =>
					vaga
						? chamarApi<{ documentoId: string; uploadUrl: string }>('/documentos/personalizados', {
								metodo: 'POST',
								corpo: {
									negociacaoId: vaga.negociacaoId,
									personalizadoId: vaga.id,
									nomeArquivo: arquivo.name,
									contentType: arquivo.type,
									tamanhoBytes: arquivo.size,
								},
							})
						: chamarApi<{ documentoId: string; uploadUrl: string }>('/documentos', {
								metodo: 'POST',
								corpo: {
									negociacaoId: negociacaoAtivaId,
									tipo: tipoEscolhido,
									nomeArquivo: arquivo.name,
									contentType: arquivo.type,
									tamanhoBytes: arquivo.size,
								},
							}),
				subir: url =>
					fetch(url, { method: 'PUT', headers: { 'Content-Type': arquivo.type }, body: arquivo }).then(
						r => r.ok,
						() => false,
					),
				confirmar: async id => {
					await chamarApi(`/documentos/${id}/confirmar`, { metodo: 'POST' })
				},
			})
			// o modal fica em "Anexando…" até a lista chegar com a linha em revisão: fechar antes
			// mostraria a linha velha por um instante, sob o aviso de que deu certo
			await leitura.recarregar()
			setArquivo(null)
			setAnexo(null)
			setAviso({ texto: textoDoAviso(nomeDe(tipoEscolhido), quemAvisa), chave: Date.now() })
			aoMudar?.()
		} catch (e) {
			// O limite pode ter baixado entre a leitura da tela e o envio: a API responde com o limite novo.
			if (e instanceof ErroDaApi && e.codigo === 'ARQUIVO_ACIMA_DO_LIMITE') {
				// A resposta de erro da API só traz o código: o limite novo vem da própria leitura da B09.
				const atual = await chamarApi<DocumentosLidos>(`/clientes/${clienteId}/documentos`).catch(() => null)
				leitura.recarregar()
				setErro(
					atual
						? `O arquivo passa do limite de ${atual.limiteDeArquivoMb} MB.`
						: 'O arquivo passa do limite de tamanho por arquivo. Recarregue a página para ver o limite atual.',
				)
			} else {
				setErro(vaga ? mensagemDoPersonalizado(e) : mensagemDoAnexo(e))
			}
		} finally {
			setAnexando(false)
		}
	}

	return (
		<>
			<DocumentosDoCliente
				embutido={embutido}
				somenteLeitura={somenteLeitura}
				renda={{
					rotulo: declarada ? rotuloDaRenda(declarada) : null,
					leva: declarada ? textoDaPrimeiraLeva(declarada.tipo) : undefined,
					aoDeclarar: somenteLeitura ? undefined : abrirRenda,
				}}
				estadoCivil={
					estadoDeclarado === undefined
						? undefined
						: {
								rotulo: rotuloDoEstadoCivil(estadoDeclarado),
								// a certidão vem da vaga da segunda leva, como a API a pede (`certidaoDo`)
								leva: leitura.dados.levas
									.find(l => l.leva === 'SEGUNDA')
									?.itens.map(i => textoDaCertidao(i.tipo))
									.find(Boolean),
								aoDeclarar: somenteLeitura ? undefined : abrirEstadoCivil,
							}
				}
				iniciais={iniciais}
				cliente={cliente.nome}
				resumo={resumoDaB09(leitura.dados, aprovados, exigidos)}
				limiteDeArquivoMb={limiteDeArquivoMb}
				telefone={telefone}
				dicaDoAnexar={dica}
				prazo={seloDoAcesso(
					leitura.dados.levas.flatMap(l => l.itens),
					negociacaoAtivaId,
				)}
				documentos={documentos}
				historico={{
					aberto: historicoAberto,
					grupos:
						leituraDoHistorico.estado === 'pronta'
							? montarHistoricoDosDocumentos(
									leituraDoHistorico.dados.eventos,
									tipo => NOME[tipo as Tipo] ?? tipo,
								)
							: null,
					foraDoAlcance:
						leituraDoHistorico.estado === 'pronta' ? leituraDoHistorico.dados.foraDoAlcance : undefined,
					erro:
						leituraDoHistorico.estado === 'erro'
							? 'Não foi possível carregar o histórico. Tente de novo.'
							: undefined,
					aoAlternar: () => setHistoricoAberto(aberto => !aberto),
				}}
				anexo={anexoAberto}
				arquivo={arquivo?.name ?? null}
				anexando={anexando}
				erro={erro}
				aviso={aviso}
				aoAgir={agir}
				aoAbrirAnexo={() => abrirOAnexo()}
				aoEscolherTipo={tipo => anexo && setAnexo({ ...anexo, escolhido: tipo || null })}
				aoFecharAnexo={() => !anexando && setAnexo(null)}
				aoEscolherArquivo={escolhido => {
					setErro(undefined)
					setArquivo(escolhido)
				}}
				aoAnexar={anexar}
				aoSumirAviso={sumirAviso}
				ocupada={pedido.ocupada}
				erroDaLinha={pedido.erro}
				// só com a API que conhece o documento personalizado (ela manda `personalizados`): a Vercel
				// publica antes do Render, e a de antes responderia 404 de rota
				aoPedirOutro={
					negociacaoAtivaId && leitura.dados.personalizados
						? () => setOutro({ nome: '', descricao: '', arquivo: null })
						: undefined
				}
			/>
			<AnimatePresence>
				{aberto ? (
					<DialogoDoDocumento
						key="documento"
						id={aberto.id}
						titulo={aberto.titulo}
						nomeArquivo={aberto.nomeArquivo}
						aoFechar={() => setAberto(null)}
					/>
				) : null}
				{outro ? (
					<DialogoDoDocumentoPersonalizado
						key="outro"
						subtitulo={cliente.nome}
						nome={outro.nome}
						descricao={outro.descricao}
						arquivo={outro.arquivo?.name ?? null}
						vagaAberta={Boolean(outro.vagaId)}
						limiteDeArquivoMb={limiteDeArquivoMb}
						enviando={outro.enviando}
						erro={outro.erro}
						aoMudarNome={nome => setOutro({ ...outro, nome, erro: undefined })}
						aoMudarDescricao={descricao => setOutro({ ...outro, descricao, erro: undefined })}
						aoEscolherArquivo={arquivo => setOutro({ ...outro, arquivo, erro: undefined })}
						aoCancelar={() => {
							if (outro.enviando) return
							// a vaga aberta numa tentativa que falhou fica pendente na lista: relê para ela aparecer
							if (outro.vagaId) void leitura.recarregar()
							setOutro(null)
						}}
						aoConfirmar={enviarOutro}
					/>
				) : null}
				{cancelando ? (
					<DialogoDeCancelarPedido
						key="cancelar-pedido"
						nome={cancelando.nome}
						enviando={cancelando.enviando}
						erro={cancelando.erro}
						aoVoltar={() => setCancelando(null)}
						aoConfirmar={confirmarCancelamento}
					/>
				) : null}
				{renda ? (
					<DialogoDeRenda
						key="renda"
						tipo={renda.tipo}
						valor={renda.valor}
						trocando={declarada !== null}
						salvando={renda.salvando}
						erro={renda.erro}
						aoMudarTipo={tipo => setRenda({ ...renda, tipo, erro: undefined })}
						aoMudarValor={valor => setRenda({ ...renda, valor: mascararDinheiro(valor), erro: undefined })}
						aoCancelar={() => setRenda(null)}
						aoSalvar={salvarRenda}
					/>
				) : null}
				{estadoCivil ? (
					<DialogoDeEstadoCivil
						key="estado-civil"
						estado={estadoCivil.estado}
						trocando={Boolean(estadoDeclarado)}
						salvando={estadoCivil.salvando}
						erro={estadoCivil.erro}
						aoMudar={estado => setEstadoCivil({ ...estadoCivil, estado, erro: undefined })}
						aoCancelar={() => setEstadoCivil(null)}
						aoSalvar={salvarEstadoCivil}
					/>
				) : null}
			</AnimatePresence>
		</>
	)
}
