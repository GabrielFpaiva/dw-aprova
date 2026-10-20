'use client'

import { CircleArrowRight } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { acoesDaNegociacao, type EtapaDaNegociacao, textoSemProcesso } from '@/lib/hub/acoesDaNegociacao'
import { baixarPrintDaAnalise, type CreditoLido, resumoDoCredito } from '@/lib/hub/analiseDeCredito'
import { type AnotacaoLida, comAnotacoes } from '@/lib/hub/anotacao'
import { baixarArquivo, chamarApi, ErroDaApi, type Leitura, useLeitura } from '@/lib/hub/api'
import { avisoDaAcaoDoFinanciamento, NEGOCIACAO_CANCELADA, UNIDADE_TROCADA } from '@/lib/hub/avisosDeSucesso'
import { avisoDaDesistencia, type DesistenciaAvisada, notaDoReaviso } from '@/lib/hub/desistencia'
import {
	mensagemDoContrato,
	mensagemDoErro,
	mensagemDoErroDaEntrega,
	mensagemDoErroDoAssinado,
} from '@/lib/hub/errosDaNegociacao'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { ACAO_DO_PASSO, type FinanceiroLido, proximoPasso, REGISTRADO } from '@/lib/hub/financeiro'
import { avisoDoCancelamento } from '@/lib/hub/followUp'
import { diaMes, dinheiro, esperaDesde, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import {
	type AssinaturaLida,
	caminhoDoFormulario,
	complementoDaAssinatura,
	enviarAssinado,
	problemaDoFormulario,
} from '@/lib/hub/formulario'
import { navegar } from '@/lib/hub/navegacao'
import {
	caminhoDaSimulacao,
	nomeDoPdfDaSimulacao,
	type SimulacaoNoPainel,
	simulacaoPronta,
} from '@/lib/hub/simulacao'
import { useAcao } from '@/lib/hub/useAcao'
import { ETAPA_ADICIONADA, useAdicionarEtapa } from '@/lib/hub/useAdicionarEtapa'
import { useAnaliseDeCredito } from '@/lib/hub/useAnaliseDeCredito'
import { useRegistrarFinanceiro } from '@/lib/hub/useRegistrarFinanceiro'
import { AvisoFlutuante } from '../../AvisoFlutuante'
import { DialogoDeAnaliseDeCredito } from '../../DialogoDeAnaliseDeCredito'
import { DialogoDeAnotacao } from '../../DialogoDeAnotacao'
import { DialogoDoFinanceiro } from '../../DialogoDoFinanceiro'
import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from '../../DialogosDaNegociacao'
import { EstadoDaTela, EstadoNaAba } from '../../EstadoDaTela'
import {
	type EtapaBancaria,
	etapaBancaria,
	rotuloNoCabecalho,
	type SITUACAO_NEGOCIACAO,
	situacaoDaNegociacao,
} from '../../etapas'
import { HistoricoConectada, VisitasConectada } from '../../gerente/conectadas/AbasDeLeituraConectadas'
import { NOME_DO_DOCUMENTO } from '../../gerente/conectadas/documentos'
import { type PassoDaJornada, TITULO_DO_PASSO } from '../../gerente/conectadas/jornada'
import type { PassoLinhaDoTempo } from '../../LinhaDoTempo'
import { DialogoDeEntrega } from '../DialogoDeEntrega'
import type { AbaDaNegociacao } from '../Negociacao'
import { NegociacaoDoCorretor } from '../Negociacao'
import { DocumentosConectada } from './DocumentosConectada'
import { NAVBAR_DO_CORRETOR } from './navbar'

type Passo = { passo: string; estado: 'feito' | 'atual' | 'futuro'; em: Date | null; detalhe: string | null }

/**
 * O que `GET /hub/corretor/negociacoes/:id` devolve (NegociacaoDoCorretorOutputSchema, na API). O
 * `GET /hub/admin/negociacoes/:id` do Gerente devolve o mesmo sem o telefone (DetalheDaNegociacaoOutputSchema).
 */
interface NegociacaoLida {
	negociacao: {
		id: string
		clienteId: string
		cliente: string
		/** "Reserva do Vale · T2 · 411", ou "Reserva do Vale · Térreo" sem unidade (task 93). */
		unidade: string
		/** Nulo sem unidade e sem o valor do empreendimento informado (task 93). */
		valor: string | null
		situacao: keyof typeof SITUACAO_NEGOCIACAO
		iniciadaEm: Date
	}
	/** A etapa crua: os botões dependem dela, e a `situacao` some sob um pedido antigo. */
	etapa: EtapaDaNegociacao
	/** Completo, para o WhatsApp; não vem na leitura do Gerente. */
	telefone?: string | null
	jornada: Passo[]
	/** Task 93: sem unidade, `bloco` e `numero` ficam nulos (e a API de antes ainda manda os dois). */
	unidade: { empreendimento: string; bloco: string | null; numero: string | null }
	financiamento: {
		processoId: string
		correspondente: string | null
		/** Task 92: a API de antes não o traz. */
		correspondenteWhatsapp?: string | null
		etapa: EtapaBancaria
		parcelaEstimada: string | null
		entrada: string | null
		atualizadoEm: Date
		/** A vigente; "Ver PDF" e "Baixar PDF" vão por ela. */
		simulacao: SimulacaoNoPainel | null
		inconformidade: { retornoId: string; texto: string; criadaEm: Date } | null
		/** A análise de crédito (task 65); a API de antes da task não manda. */
		credito?: CreditoLido | null
		/** Os marcos da etapa de assinatura (task 03); a API de antes da task não manda. */
		assinatura?: AssinaturaLida
	} | null
	pendencia: { documentoId: string; criadaPor: string | null; criadaEm: Date; texto: string } | null
	documentacaoQueFalta: string[]
	/** Tudo o que falta é da segunda leva (review do Codex na #297): o próximo passo da B16 fala dela. */
	faltaSoASegundaLeva?: boolean
	/** Os números das abas Documentos e Visitas; não vem na leitura do Gerente, que não tem essas abas. */
	contagem?: { documentos: number; visitas: number }
	/**
	 * As etapas personalizadas (task 67), intercaladas na linha do tempo. Opcional: a API de antes da
	 * task não manda o campo, e o site pode ser publicado antes dela.
	 */
	anotacoes?: AnotacaoLida[]
	/** O último aviso de desistência (task 44); não vem na leitura do Gerente nem na API de antes. */
	desistenciaAvisada?: DesistenciaAvisada | null
	/**
	 * O que a API oferece além da etapa crua: `CADASTRAR_SIMULACAO` leva à C04 (task 66), na leitura do
	 * corretor; `REGISTRAR_ANALISE_DE_CREDITO` (task 65) e `REGISTRAR_FINANCEIRO` (task 69), na do
	 * Gerente. A API de antes não manda.
	 */
	acoes?: string[]
	/** O pós-conformidade (task 68); null antes da conformidade, e a API de antes da task 69 não manda. */
	financeiro?: FinanceiroLido | null
}

/** As etapas em que a negociação acabou: não recebe anotação (`NEGOCIACAO_ENCERRADA`). */
const ENCERRADAS: readonly EtapaDaNegociacao[] = ['IMOVEL_ENTREGUE', 'CANCELADA']

/** `RENDA` não é documento: a API a põe na lista porque a sinalização recusa sem ela (B09, "Declarar renda"). */
const nomeDoQueFalta = (tipo: string) =>
	tipo === 'RENDA'
		? 'a renda do cliente (declarar)'
		: tipo === 'ESTADO_CIVIL'
			? 'o estado civil do cliente (declarar)'
			: (NOME_DO_DOCUMENTO[tipo] ?? tipo)

/** O título que o pen dá ao passo, o mesmo da jornada do Gerente; um passo novo da API aparece cru. */
export const tituloDoPasso = (passo: string): string => TITULO_DO_PASSO[passo as PassoDaJornada] ?? passo

/** "Criada por Rodrigo Caldas há 1 dia"; sem o nome, "Criada pelo correspondente há 1 dia". */
export const autoriaDaPendencia = (criadaPor: string | null, criadaEm: Date, agora: Date): string =>
	`Criada ${criadaPor ? `por ${criadaPor}` : 'pelo correspondente'} ${esperaDesde(criadaEm, agora)}`

/** "Pedida pelo correspondente há 2 dias". */
export const autoriaDaCorrecao = (criadaEm: Date, agora: Date): string =>
	`Pedida pelo correspondente ${esperaDesde(criadaEm, agora)}`

/** "23/08 · há 11 dias", o valor da "Última atualização" do financiamento. */
export const desdeAAtualizacao = (atualizadoEm: Date, agora: Date): string =>
	`${diaMes(atualizadoEm)} · ${esperaDesde(atualizadoEm, agora)}`

type Aberto = 'trocar' | 'cancelar' | 'avisar' | 'entrega' | null

/** O aviso verde depois de confirmar a entrega. */
const ENTREGA_REGISTRADA = 'Entrega registrada. A negociação foi concluída.'

/** A versão do formulário na leitura (`formularioEm`); vazia sem leitura pronta ou sem formulário liberado. */
function versaoLida(leitura: Leitura<NegociacaoLida>): string {
	if (leitura.estado !== 'pronta') return ''
	const em = leitura.dados.financiamento?.assinatura?.formularioEm
	return em == null ? '' : String(em)
}

/** Na visão do Gerente, nenhum botão que escreve: ele vê, não opera (decisão 11 do Hub sem admin). */
const SEM_ACOES: ReturnType<typeof acoesDaNegociacao> = {
	trocar: 'oculto',
	cancelar: 'oculto',
	avisarDesistencia: false,
	sinalizarDocumentacao: 'oculto',
	aceitarSimulacao: 'oculto',
	registrarContrato: false,
	registrarEntrega: false,
	cadastrarSimulacao: false,
	baixarFormulario: false,
	registrarEntrevista: false,
	registrarAssinado: false,
}

/**
 * B08 ligada à API. Com `somenteLeitura`, as abas Negociação e Financiamento do cliente na visão do
 * Gerente (D05): lê pela A06 dele e só deixa abrir o PDF da simulação.
 */
export function NegociacaoDoCorretorConectada({
	iniciais,
	id,
	embutido = false,
	soFinanciamento = false,
	somenteLeitura = false,
	aoAnexarDocumentos,
	aoMudar,
	abrirEntrega = false,
	aoAtenderEntrega,
}: {
	iniciais: string
	id: string
	/** Dentro da aba Negociação do cliente (B16, teste de 28/09): sem moldura de página. */
	embutido?: boolean
	/** Na aba Financiamento do cliente: só o bloco do financiamento. */
	soFinanciamento?: boolean
	/** O Gerente, embutido no cliente: `GET /hub/admin/negociacoes/:id`, sem botão que escreve. */
	somenteLeitura?: boolean
	/** Dentro do cliente, "Anexar documentos" troca para a aba Documentos em vez de sair da tela. */
	aoAnexarDocumentos?: () => void
	/** Avisa a tela do cliente que a negociação mudou, para ela reler o próximo passo. */
	aoMudar?: () => void
	/**
	 * O "Registrar entrega" do próximo passo do cliente (B16) pediu o diálogo: ele abre assim que a
	 * leitura mostrar o contrato assinado, e `aoAtenderEntrega` avisa que o pedido foi atendido.
	 */
	abrirEntrega?: boolean
	aoAtenderEntrega?: () => void
}) {
	const [aba, setAba] = useState<AbaDaNegociacao>('JORNADA')
	const leitura = useLeitura<NegociacaoLida>(
		somenteLeitura ? `/hub/admin/negociacoes/${id}` : `/hub/corretor/negociacoes/${id}`,
	)
	/** O "Anexar" da B08 abre a aba Documentos com o modal, como o próximo passo da B16. */
	const [pedirAnexo, setPedirAnexo] = useState(false)
	const [aberto, setAberto] = useState<Aberto>(null)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	const [empreendimentoId, setEmpreendimentoId] = useState<string | null>(null)
	const [unidadeNovaId, setUnidadeNovaId] = useState<string | null>(null)
	/** A ação do financiamento em curso; a ref trava o segundo clique no mesmo tick. */
	const [emCurso, setEmCurso] = useState<
		'aceite' | 'contrato' | 'sinalizacao' | 'correcao' | 'entrevista' | 'assinado' | null
	>(null)
	const financiamentoEmVoo = useRef(false)
	const enviandoFinanciamento = emCurso !== null
	const [erroDaTela, setErroDaTela] = useState<string | undefined>()
	/** A entrega (task 12): a trava de duplo clique e o erro, que fica no diálogo. */
	const entrega = useAcao(mensagemDoErroDaEntrega)
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const semAviso = useCallback(() => setAviso(null), [])
	/** A marca "desistiu pela parcela" do cancelamento (task 71): agenda o follow-up mensal. */
	const [pelaParcela, setPelaParcela] = useState(false)
	const contratoAssinado = leitura.estado === 'pronta' && leitura.dados.etapa === 'CONTRATO_ASSINADO'
	/**
	 * A análise de crédito do Gerente (task 65), na D05 em leitura: a única escrita da visão dele aqui,
	 * e só quando a A06 a oferece. O POST relê antes de fechar o diálogo, e avisa a tela do cliente.
	 */
	const podeAnalisar =
		somenteLeitura &&
		leitura.estado === 'pronta' &&
		Boolean(leitura.dados.financiamento) &&
		(leitura.dados.acoes?.includes('REGISTRAR_ANALISE_DE_CREDITO') ?? false)
	const analise = useAnaliseDeCredito(
		leitura.estado === 'pronta' ? (leitura.dados.financiamento?.processoId ?? null) : null,
		leitura.recarregar,
		// só o Gerente registra por aqui (a D05 em leitura)
		true,
	)
	/**
	 * O financeiro (task 69): o corretor lê o painel; o Gerente, na D05 em leitura, registra a próxima
	 * etapa quando a A06 a oferece (`REGISTRAR_FINANCEIRO`, a mesma regra da fila).
	 */
	const financeiro = leitura.estado === 'pronta' ? (leitura.dados.financeiro ?? null) : null
	const passoDoFinanceiro =
		somenteLeitura &&
		financeiro &&
		leitura.estado === 'pronta' &&
		(leitura.dados.acoes?.includes('REGISTRAR_FINANCEIRO') ?? false)
			? proximoPasso(financeiro.etapa)
			: null
	const registroFinanceiro = useRegistrarFinanceiro(leitura.recarregar)
	/** O "Adicionar etapa" (task 67): o POST relê a B08 antes de fechar o diálogo. */
	const adicionarEtapa = useAdicionarEtapa(id, leitura.recarregar)
	/**
	 * Só o corretor, com a negociação viva e a API que já manda `anotacoes`: a de antes não tem a rota
	 * de escrita. O diálogo aberto também some se a releitura deixar de oferecer a ação.
	 */
	const podeAnotar =
		!somenteLeitura &&
		leitura.estado === 'pronta' &&
		Array.isArray(leitura.dados.anotacoes) &&
		!ENCERRADAS.includes(leitura.dados.etapa)

	useEffect(() => {
		if (!abrirEntrega || leitura.estado !== 'pronta') return
		if (contratoAssinado && !somenteLeitura) {
			setAberto('entrega')
			entrega.limparErro()
		}
		aoAtenderEntrega?.()
	}, [abrirEntrega, leitura.estado, contratoAssinado, somenteLeitura, aoAtenderEntrega, entrega.limparErro])

	/**
	 * `PATCH /negociacoes/:id/etapa`, sem corpo: com o contrato assinado, o único passo comercial é a
	 * entrega (`AvancarEtapa`). O diálogo fecha só depois de a B08 reler a etapa nova; um erro fica
	 * nele. Um 409 quer dizer que a tela estava velha, e ela relê por baixo do diálogo.
	 */
	async function registrarEntrega() {
		const certo = await entrega.executar('entrega', async () => {
			try {
				await chamarApi(`/negociacoes/${id}/etapa`, { metodo: 'PATCH', corpo: {} })
			} catch (e) {
				if (e instanceof ErroDaApi && e.status === 409) void leitura.recarregar()
				throw e
			}
			await leitura.recarregar()
		})
		if (!certo) return
		setAberto(null)
		setAviso({ texto: ENTREGA_REGISTRADA, chave: Date.now() })
		aoMudar?.()
	}

	/**
	 * As duas ações da 1D, sem diálogo: o erro vai no aviso flutuante. Um 409 quer dizer que a tela
	 * estava velha, e ela recarrega junto com o aviso.
	 */
	async function agirNoFinanciamento(caminho: string, metodo: 'POST' | 'PATCH' = 'POST') {
		if (financiamentoEmVoo.current) return
		financiamentoEmVoo.current = true
		setEmCurso(
			caminho.endsWith('/aceite')
				? 'aceite'
				: caminho.endsWith('/entrevista')
					? 'entrevista'
					: caminho.endsWith('/contrato-assinado')
						? 'contrato'
						: caminho.endsWith('/resolucao')
							? 'correcao'
							: 'sinalizacao',
		)
		setErroDaTela(undefined)
		try {
			await chamarApi(caminho, { metodo, corpo: {} })
			// o botão gira até a etapa nova estar na tela
			await leitura.recarregar()
			const texto = avisoDaAcaoDoFinanciamento(caminho)
			if (texto) setAviso({ texto, chave: Date.now() })
			aoMudar?.()
		} catch (e) {
			// o contrato tem texto próprio para a unidade que mudou (task 101, A13)
			setErroDaTela(caminho.endsWith('/contrato-assinado') ? mensagemDoContrato(e) : mensagemDoErro(e))
			// a entrevista recusada pela renda (A10): a tela mostrava uma ação que não vale mais
			if (e instanceof ErroDaApi && (e.status === 409 || e.codigo === 'ENTREVISTA_SO_RENDA_INFORMAL'))
				await leitura.recarregar()
		} finally {
			financiamentoEmVoo.current = false
			setEmCurso(null)
		}
	}
	/**
	 * O formulário assinado pelo corretor (task 88, reunião de 08/10): o PDF escolhido sobe em dois passos
	 * (`enviarAssinado`) e o marco fecha. O arquivo errado se confere aqui, antes de subir, com o código que
	 * a API daria; o limite de tamanho é a API que cobra (a B08 não lê o da G05).
	 */
	async function enviarFormularioAssinado(processoId: string, arquivo: File) {
		if (financiamentoEmVoo.current) return
		financiamentoEmVoo.current = true
		setEmCurso('assinado')
		setErroDaTela(undefined)
		try {
			const problema = problemaDoFormulario(arquivo, Number.POSITIVE_INFINITY)
			if (problema) throw new ErroDaApi(422, problema)
			await enviarAssinado(processoId, arquivo)
			await leitura.recarregar()
			setAviso({
				texto: 'Formulário assinado enviado. O correspondente foi avisado para mandar ao banco.',
				chave: Date.now(),
			})
			aoMudar?.()
		} catch (e) {
			setErroDaTela(mensagemDoErroDoAssinado(e))
			if (e instanceof ErroDaApi && e.status === 409) await leitura.recarregar()
		} finally {
			financiamentoEmVoo.current = false
			setEmCurso(null)
		}
	}
	const [abrindoPdf, setAbrindoPdf] = useState(false)
	const [baixandoFormulario, setBaixandoFormulario] = useState(false)
	/**
	 * O formulário respondeu `FORMULARIO_INEXISTENTE` (A12): a releitura não tira o botão, isto tira — só
	 * enquanto a leitura trouxer a mesma versão (`formularioEm`) que tinha no 404; outra liberação a devolve.
	 */
	const [formularioIndisponivelNaVersao, setFormularioIndisponivelNaVersao] = useState<{
		versao: string
	} | null>(null)
	const [baixandoPrint, setBaixandoPrint] = useState(false)
	/**
	 * O print que o correspondente anexou à análise (task 96): `POST …/analise-de-credito/print`, como o
	 * formulário — sem finalidade nem carimbo, e auditado. Baixa direto.
	 */
	async function baixarPrint(processoId: string) {
		if (baixandoPrint) return
		setBaixandoPrint(true)
		setErroDaTela(undefined)
		try {
			await baixarPrintDaAnalise(processoId)
		} catch (e) {
			setErroDaTela(mensagemDoErro(e))
			if (e instanceof ErroDaApi && e.status === 404) await leitura.recarregar()
		} finally {
			setBaixandoPrint(false)
		}
	}
	/**
	 * O formulário que o correspondente liberou (task 03): `POST /processos-caixa/:id/formulario/arquivo`,
	 * como o PDF da simulação — sem finalidade nem carimbo, e auditado. Baixa direto: é para imprimir.
	 */
	async function baixarFormulario(processoId: string) {
		if (baixandoFormulario) return
		// a versão que a leitura trazia quando o download foi pedido
		const versaoDoFormulario = versaoLida(leitura)
		setBaixandoFormulario(true)
		setErroDaTela(undefined)
		try {
			const url = URL.createObjectURL(await baixarArquivo(caminhoDoFormulario(processoId), {}))
			const link = document.createElement('a')
			link.href = url
			link.download = 'formulario-para-assinar.pdf'
			link.click()
			setTimeout(() => URL.revokeObjectURL(url), 60_000)
		} catch (e) {
			setErroDaTela(mensagemDoErro(e))
			// o arquivo sumiu: a leitura ainda oferece a ação, então o botão sai daqui, como na C02
			if (e instanceof ErroDaApi && e.codigo === 'FORMULARIO_INEXISTENTE')
				setFormularioIndisponivelNaVersao({ versao: versaoDoFormulario })
			if (e instanceof ErroDaApi && (e.status === 404 || e.status === 409)) await leitura.recarregar()
		} finally {
			setBaixandoFormulario(false)
		}
	}
	/**
	 * O PDF da simulação (spec da simulação por PDF, §4): `POST /simulacoes/:id/pdf`, sem finalidade
	 * e sem carimbo, e mesmo assim auditado. "Ver" abre numa aba; a aba nasce antes do `await`, senão
	 * o navegador a trata como pop-up.
	 */
	async function abrirPdf(simulacao: SimulacaoNoPainel, modo: 'ver' | 'baixar') {
		if (abrindoPdf) return
		setAbrindoPdf(true)
		setErroDaTela(undefined)
		const aba = modo === 'ver' ? window.open('', '_blank') : null
		try {
			const url = URL.createObjectURL(await baixarArquivo(`/simulacoes/${simulacao.id}/pdf`, {}))
			if (aba) aba.location.href = url
			else {
				const link = document.createElement('a')
				link.href = url
				link.download = nomeDoPdfDaSimulacao(simulacao)
				link.click()
			}
			setTimeout(() => URL.revokeObjectURL(url), 60_000)
		} catch (e) {
			aba?.close()
			setErroDaTela(mensagemDoErro(e))
		} finally {
			setAbrindoPdf(false)
		}
	}
	/** As rotas que o corretor já lê (B10), só com o diálogo da troca aberto. */
	const empreendimentos = useLeitura<{ empreendimentos: { id: string; nome: string; publicado: boolean }[] }>(
		aberto === 'trocar' ? '/hub/admin/imoveis' : null,
	)
	const unidades = useLeitura<{ unidades: { id: string; bloco: string; numero: string }[] }>(
		aberto === 'trocar' && empreendimentoId
			? `/hub/admin/imoveis/${empreendimentoId}?estado=DISPONIVEL`
			: null,
	)

	function abrir(qual: Exclude<Aberto, null>) {
		entrega.limparErro()
		setAberto(qual)
		setMotivo('')
		setPelaParcela(false)
		setErro(undefined)
		setEmpreendimentoId(null)
		setUnidadeNovaId(null)
	}

	async function enviar(
		caminho: string,
		corpo: Record<string, string | boolean>,
		depois?: (resposta: unknown) => void,
	) {
		setEnviando(true)
		setErro(undefined)
		try {
			const resposta = await chamarApi<unknown>(caminho, { metodo: 'POST', corpo })
			// fecha com a B08 já relida: fechado antes, o diálogo deixava a etapa velha por um instante
			await leitura.recarregar()
			setAberto(null)
			depois?.(resposta)
			aoMudar?.()
		} catch (e) {
			setErro(mensagemDoErro(e))
			// 409: a tela estava velha; relê por baixo do diálogo, que fica com o erro
			if (e instanceof ErroDaApi && e.status === 409) void leitura.recarregar()
		} finally {
			setEnviando(false)
		}
	}
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Atualizar etapa', icone: CircleArrowRight },
	}
	if (leitura.estado !== 'pronta')
		return embutido ? (
			<EstadoNaAba erro={leitura.estado === 'erro' ? leitura.erro : undefined} />
		) : (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.B08}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { negociacao, jornada, financiamento, pendencia } = leitura.dados
	const telefone = somenteLeitura ? null : (leitura.dados.telefone ?? null)
	/** Na página, troca para a aba Documentos com o modal aberto; dentro do cliente, quem manda é ele. */
	const irAnexar =
		aoAnexarDocumentos ??
		(() => {
			setAba('DOCUMENTOS')
			setPedirAnexo(true)
		})
	const agora = new Date()
	const situacao = rotuloNoCabecalho(negociacao.situacao, situacaoDaNegociacao(negociacao.situacao))

	const passos: PassoLinhaDoTempo[] = comAnotacoes(
		jornada.map(p => ({
			passo: {
				titulo: tituloDoPasso(p.passo),
				detalhe: [p.em ? diaMes(p.em) : null, p.detalhe].filter(Boolean).join(' · ') || '—',
				estado: p.estado,
			},
			em: p.em,
		})),
		leitura.dados.anotacoes,
	)

	const subtitulo = `${negociacao.cliente} · ${negociacao.unidade}`
	const acoes = somenteLeitura
		? SEM_ACOES
		: acoesDaNegociacao({ ...leitura.dados, comUnidade: Boolean(leitura.dados.unidade.bloco) })
	const comMotivo = {
		subtitulo,
		motivo,
		enviando,
		erro,
		aoMudarMotivo: setMotivo,
		aoVoltar: () => setAberto(null),
	}
	const dialogo =
		registroFinanceiro.aberto && passoDoFinanceiro === registroFinanceiro.aberto.passo ? (
			<DialogoDoFinanceiro
				passo={registroFinanceiro.aberto.passo}
				subtitulo={subtitulo}
				digitado={registroFinanceiro.digitado}
				salvando={registroFinanceiro.salvando}
				erroNoCampo={registroFinanceiro.erroNoCampo}
				erro={registroFinanceiro.erro}
				aoMudar={registroFinanceiro.mudar}
				aoCancelar={registroFinanceiro.fechar}
				aoSalvar={async () => {
					const passo = registroFinanceiro.aberto?.passo
					if (!passo || !(await registroFinanceiro.salvar())) return
					setAviso({ texto: REGISTRADO[passo], chave: Date.now() })
					aoMudar?.()
				}}
			/>
		) : analise.aberto && podeAnalisar ? (
			<DialogoDeAnaliseDeCredito
				subtitulo={subtitulo}
				resultado={analise.resultado}
				condicao={analise.condicao}
				salvando={analise.salvando}
				erro={analise.erro}
				aoEscolher={analise.escolher}
				aoMudarCondicao={analise.mudarCondicao}
				comAnexos={
					leitura.estado === 'pronta' && (leitura.dados.acoes?.includes('ANEXOS_DA_ANALISE') ?? false)
				}
				descricao={analise.descricao}
				aoMudarDescricao={analise.mudarDescricao}
				print={analise.print}
				aoEscolherPrint={analise.escolherPrint}
				aoCancelar={analise.fechar}
				aoSalvar={async () => {
					const texto = await analise.salvar()
					if (!texto) return
					setAviso({ texto, chave: Date.now() })
					aoMudar?.()
				}}
			/>
		) : aberto === 'trocar' ? (
			<TrocarUnidade
				{...comMotivo}
				subtitulo={`Hoje: ${negociacao.unidade}`}
				empreendimentos={
					empreendimentos.estado === 'pronta'
						? empreendimentos.dados.empreendimentos.filter(e => e.publicado)
						: []
				}
				empreendimentoId={empreendimentoId}
				unidades={
					unidades.estado === 'pronta'
						? unidades.dados.unidades.map(u => ({ id: u.id, rotulo: `${u.bloco} · ${u.numero}` }))
						: []
				}
				unidadeNovaId={unidadeNovaId}
				carregandoEmpreendimentos={empreendimentos.estado === 'carregando'}
				carregandoUnidades={Boolean(empreendimentoId) && unidades.estado === 'carregando'}
				erroDasListas={
					empreendimentos.estado === 'erro' || unidades.estado === 'erro'
						? 'Não deu para carregar as unidades. Feche e abra de novo.'
						: undefined
				}
				aoEscolherEmpreendimento={escolhido => {
					setEmpreendimentoId(escolhido || null)
					setUnidadeNovaId(null)
				}}
				aoEscolherUnidade={escolhida => setUnidadeNovaId(escolhida || null)}
				aoConfirmar={() =>
					unidadeNovaId &&
					enviar(`/negociacoes/${id}/troca-de-unidade`, { unidadeNovaId, motivo: motivo.trim() }, () =>
						setAviso({ texto: UNIDADE_TROCADA, chave: Date.now() }),
					)
				}
			/>
		) : aberto === 'cancelar' ? (
			<CancelarNegociacao
				{...comMotivo}
				pelaParcela={pelaParcela}
				aoMarcarPelaParcela={setPelaParcela}
				aoConfirmar={() =>
					enviar(
						`/negociacoes/${id}/cancelamento`,
						// o campo só vai marcado: a API de antes descarta, e o `avisoDoCancelamento` conta
						pelaParcela ? { motivo: motivo.trim(), desistenciaPelaParcela: true } : { motivo: motivo.trim() },
						resposta => {
							// sem o follow-up da parcela, o cancelamento fechava calado
							const texto = avisoDoCancelamento(pelaParcela, resposta) ?? {
								tom: 'ok' as const,
								texto: NEGOCIACAO_CANCELADA,
							}
							if (texto?.tom === 'ok') setAviso({ texto: texto.texto, chave: Date.now() })
							else if (texto) setErroDaTela(texto.texto)
						},
					)
				}
			/>
		) : aberto === 'avisar' ? (
			<AvisarDesistencia
				{...comMotivo}
				nota={notaDoReaviso(leitura.dados.desistenciaAvisada)}
				aoConfirmar={() =>
					enviar(`/negociacoes/${id}/aviso-de-desistencia`, { motivo: motivo.trim() }, () =>
						setAviso({ texto: avisoDaDesistencia, chave: Date.now() }),
					)
				}
			/>
		) : adicionarEtapa.aberto && podeAnotar ? (
			<DialogoDeAnotacao
				subtitulo={subtitulo}
				texto={adicionarEtapa.texto}
				salvando={adicionarEtapa.salvando}
				erro={adicionarEtapa.erro}
				aoMudarTexto={adicionarEtapa.mudarTexto}
				aoCancelar={adicionarEtapa.fechar}
				aoSalvar={async texto => {
					if (!(await adicionarEtapa.salvar(texto))) return
					setAviso({ texto: ETAPA_ADICIONADA, chave: Date.now() })
					// como as outras escritas da B08: a B16 relê o cliente (o Histórico conta o evento)
					aoMudar?.()
				}}
			/>
		) : aberto === 'entrega' ? (
			<DialogoDeEntrega
				subtitulo={subtitulo}
				registrando={entrega.ocupada === 'entrega'}
				erro={entrega.erro}
				aoCancelar={() => setAberto(null)}
				aoConfirmar={registrarEntrega}
			/>
		) : null

	return (
		<NegociacaoDoCorretor
			iniciais={iniciais}
			cliente={{ iniciais: iniciaisDe(negociacao.cliente), nome: negociacao.cliente }}
			etapa={situacao}
			dados={`${negociacao.unidade}  ·  ${negociacao.valor ? dinheiro(negociacao.valor) : 'Valor a informar'}  ·  negociação iniciada em ${diaMes(negociacao.iniciadaEm)}`}
			abaAtiva={aba}
			passos={passos}
			whatsappDoCorrespondente={
				financiamento?.correspondenteWhatsapp
					? { telefone: financiamento.correspondenteWhatsapp, nome: financiamento.correspondente }
					: null
			}
			// "Trocar" o correspondente some para o corretor: redistribuir é do administrador.
			financiamento={
				financiamento
					? [
							{ rotulo: 'Correspondente', valor: financiamento.correspondente ?? '—' },
							{
								rotulo: 'Situação',
								valor: simulacaoPronta(financiamento)
									? 'Simulação pronta'
									: rotuloNoCabecalho(financiamento.etapa, etapaBancaria(financiamento.etapa)).rotulo,
							},
							// A análise de crédito (task 65): o resultado, a condição, o dia e quem registrou.
							...(financiamento.credito
								? [{ rotulo: 'Análise de crédito', valor: resumoDoCredito(financiamento.credito) }]
								: []),
							// O que o correspondente escreveu na análise (task 96), quando escreveu.
							...(financiamento.credito?.descricao
								? [{ rotulo: 'Descrição da análise', valor: financiamento.credito.descricao }]
								: []),
							// Os marcos da etapa de assinatura (task 03), só nela: depois do envio, já passaram.
							...(financiamento.etapa === 'AGUARDANDO_ASSINATURA' &&
							complementoDaAssinatura(financiamento.assinatura)
								? [
										{
											rotulo: 'Assinatura',
											valor: complementoDaAssinatura(financiamento.assinatura) as string,
										},
									]
								: []),
							{
								rotulo: 'Parcela estimada',
								valor: financiamento.parcelaEstimada ? dinheiro(financiamento.parcelaEstimada) : '—',
							},
							{
								rotulo: 'Entrada',
								valor: financiamento.entrada ? dinheiro(financiamento.entrada) : '—',
							},
							{
								rotulo: 'Última atualização',
								valor: desdeAAtualizacao(financiamento.atualizadoEm, agora),
							},
						]
					: null
			}
			pendencia={
				pendencia
					? {
							subtitulo: autoriaDaPendencia(pendencia.criadaPor, pendencia.criadaEm, agora),
							texto: pendencia.texto,
						}
					: null
			}
			semProcesso={textoSemProcesso(leitura.dados.etapa)}
			somenteLeitura={somenteLeitura}
			acoes={{
				...acoes,
				baixarFormulario:
					acoes.baixarFormulario &&
					!(formularioIndisponivelNaVersao && formularioIndisponivelNaVersao.versao === versaoLida(leitura)),
			}}
			dicaDesligado={mensagemDoErro(new ErroDaApi(409, 'PEDIDO_ANTIGO_PENDENTE'))}
			telefone={telefone}
			aoTrocar={() => abrir('trocar')}
			aoCancelar={() => abrir('cancelar')}
			aoAvisarDesistencia={() => abrir('avisar')}
			desistenciaAvisada={leitura.dados.desistenciaAvisada}
			documentosQueFaltam={leitura.dados.documentacaoQueFalta.map(nomeDoQueFalta)}
			aoAnexarDocumentos={irAnexar}
			embutido={embutido}
			soFinanciamento={soFinanciamento}
			aoSinalizarDocumentacao={() => agirNoFinanciamento(`/negociacoes/${id}/documentacao-anexada`)}
			inconformidade={
				financiamento?.inconformidade
					? {
							subtitulo: autoriaDaCorrecao(financiamento.inconformidade.criadaEm, agora),
							texto: financiamento.inconformidade.texto,
						}
					: null
			}
			aoCadastrarSimulacao={() =>
				financiamento &&
				// embutida na B16, a C04 volta ao cliente; na página, à B08
				navegar(
					caminhoDaSimulacao(
						financiamento.processoId,
						embutido ? `/dwhub/clientes/${negociacao.clienteId}` : undefined,
					),
				)
			}
			aoAceitarSimulacao={() =>
				financiamento && agirNoFinanciamento(`/processos-caixa/${financiamento.processoId}/aceite`)
			}
			aoBaixarFormulario={() => financiamento && baixarFormulario(financiamento.processoId)}
			baixandoFormulario={baixandoFormulario}
			aoRegistrarEntrevista={() =>
				financiamento && agirNoFinanciamento(`/processos-caixa/${financiamento.processoId}/entrevista`)
			}
			aoEnviarAssinado={
				financiamento ? arquivo => enviarFormularioAssinado(financiamento.processoId, arquivo) : undefined
			}
			aoMarcarCorrigido={() =>
				financiamento?.inconformidade &&
				agirNoFinanciamento(
					`/processos-caixa/${financiamento.processoId}/retornos/${financiamento.inconformidade.retornoId}/resolucao`,
					'PATCH',
				)
			}
			aoRegistrarContrato={() =>
				financiamento && agirNoFinanciamento(`/processos-caixa/${financiamento.processoId}/contrato-assinado`)
			}
			enviandoFinanciamento={enviandoFinanciamento}
			financiamentoEmCurso={emCurso}
			printDaAnalise={
				financiamento?.credito?.temPrint
					? { baixando: baixandoPrint, aoBaixar: () => baixarPrint(financiamento.processoId) }
					: undefined
			}
			pdfDaSimulacao={
				financiamento?.simulacao?.temPdf
					? {
							abrindo: abrindoPdf,
							aoVer: () => financiamento.simulacao && abrirPdf(financiamento.simulacao, 'ver'),
							aoBaixar: () => financiamento.simulacao && abrirPdf(financiamento.simulacao, 'baixar'),
						}
					: undefined
			}
			erro={
				erroDaTela ??
				adicionarEtapa.erroForaDoDialogo ??
				analise.erroForaDoDialogo ??
				registroFinanceiro.erroForaDoDialogo
			}
			financeiro={
				financeiro
					? {
							lido: financeiro,
							acao: passoDoFinanceiro
								? {
										rotulo: ACAO_DO_PASSO[passoDoFinanceiro],
										aoClicar: () => {
											setAberto(null)
											registroFinanceiro.abrir({ negociacaoId: id, passo: passoDoFinanceiro, subtitulo })
										},
									}
								: undefined,
						}
					: null
			}
			aoRegistrarCredito={podeAnalisar ? analise.abrir : undefined}
			dialogo={dialogo}
			aviso={<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={semAviso} />}
			aoTrocarAba={setAba}
			aoAnexar={irAnexar}
			aoAtualizarEtapa={contratoAssinado && !somenteLeitura ? () => abrir('entrega') : undefined}
			aoAdicionarEtapa={
				podeAnotar
					? () => {
							setAberto(null)
							adicionarEtapa.abrir()
						}
					: undefined
			}
			aoRegistrarEntrega={() => abrir('entrega')}
			dicaDaEtapa={
				leitura.dados.etapa === 'IMOVEL_ENTREGUE'
					? 'O imóvel já foi entregue'
					: leitura.dados.etapa === 'CANCELADA'
						? 'A negociação já foi encerrada'
						: undefined
			}
			conteudoDaAba={
				aba === 'VISITAS' ? (
					<VisitasConectada de="negociacoes" id={id} />
				) : aba === 'HISTORICO' ? (
					<HistoricoConectada de="negociacoes" id={id} />
				) : aba === 'DOCUMENTOS' ? (
					<DocumentosConectada
						embutido
						iniciais={iniciais}
						clienteId={negociacao.clienteId}
						aoMudar={() => {
							leitura.recarregar()
							aoMudar?.()
						}}
						abrirAnexo={pedirAnexo}
						aoAtenderAnexo={() => setPedirAnexo(false)}
					/>
				) : undefined
			}
			contagem={
				leitura.dados.contagem && {
					DOCUMENTOS: leitura.dados.contagem.documentos,
					VISITAS: leitura.dados.contagem.visitas,
				}
			}
		/>
	)
}
