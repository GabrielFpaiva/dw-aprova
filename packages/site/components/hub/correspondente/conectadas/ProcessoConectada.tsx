'use client'

import { RotateCcw, UserPlus, UserRound } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useSearchParams } from 'next/navigation'
import { useCallback, useRef, useState } from 'react'
import { baixarPrintDaAnalise, resumoDoCredito } from '@/lib/hub/analiseDeCredito'
import { erroDoArquivo } from '@/lib/hub/anexo'
import { comAnotacoes } from '@/lib/hub/anotacao'
import { baixarArquivo, chamarApi, ErroDaApi } from '@/lib/hub/api'
import {
	cancelarPedidoEAtualizar,
	encerraOCancelamento,
	encerrarCancelamentoRecusado,
	enviarDocumentoPersonalizado,
	mensagemDoCancelamento,
	mensagemDoPersonalizado,
	semPedidoCancelado,
} from '@/lib/hub/documentoPersonalizado'
import {
	bancoInicialDoEnvio,
	type CampoDoEnvio,
	corpoDoEnvio,
	type EnvioDigitado,
	editarEnvio,
	encerraOEnvio,
	hojeDigitado,
	mascararData,
	mensagemDoErroDoProcesso,
} from '@/lib/hub/envioAoBanco'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { BLOQUEIO_DO_FORCAR, quemEAvisado } from '@/lib/hub/forcarEtapa'
import { data, diaMes, diasNaEtapa, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { caminhoDoAssinado, liberarFormulario, problemaDoFormulario } from '@/lib/hub/formulario'
import { useAcao } from '@/lib/hub/useAcao'
import { ETAPA_ADICIONADA, useAdicionarEtapa } from '@/lib/hub/useAdicionarEtapa'
import { useAnaliseDeCredito } from '@/lib/hub/useAnaliseDeCredito'
import { useForcarEtapa } from '@/lib/hub/useForcarEtapa'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { DialogoDeAnaliseDeCredito } from '../../DialogoDeAnaliseDeCredito'
import { DialogoDeAnotacao } from '../../DialogoDeAnotacao'
import { DialogoDeCancelarPedido } from '../../DialogoDeCancelarPedido'
import { DialogoDeEscolha } from '../../DialogoDeEscolha'
import { DialogoDeForcarEtapa } from '../../DialogoDeForcarEtapa'
import { DialogoDeMotivo } from '../../DialogoDeMotivo'
import { DialogoDoDocumentoPersonalizado } from '../../DialogoDoDocumentoPersonalizado'
import { EstadoDaTela } from '../../EstadoDaTela'
import { etapaBancaria, rotuloNoCabecalho } from '../../etapas'
import { HistoricoConectada } from '../../gerente/conectadas/AbasDeLeituraConectadas'
import { NOME_DO_DOCUMENTO } from '../../gerente/conectadas/documentos'
import { NAVBAR_DO_GERENTE } from '../../gerente/navbar'
import { DialogoDeEnvio } from '../DialogoDeEnvio'
import { DialogoDeProtocolo } from '../DialogoDeProtocolo'
import { type AbaDoProcesso, type AcaoDireta, Processo } from '../Processo'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'
import {
	acoesNaTela,
	complementosDasEtapas,
	corpoDaAtribuicao,
	dadosDoProcesso,
	detalheDaEtapa,
	type ProcessoLido,
	resumoDaSimulacao,
	useProcessoDoCorrespondente,
} from './processo'

const TITULO_DA_ETAPA: Record<ProcessoLido['etapas'][number]['etapa'], string> = {
	DOCUMENTOS_RECEBIDOS: 'Documentos recebidos',
	ANALISE_CREDITO: 'Análise de crédito',
	SIMULACAO: 'Simulação',
	AGUARDANDO_ASSINATURA: 'Aguardando assinatura',
	DOCUMENTACAO_ENVIADA: 'Documentação enviada',
	EM_ANALISE: 'Em análise',
	CONFORME: 'Conformidade',
}

/** A etapa que a gerente pulou no "Avançar para…" (21/12), na linha do tempo. */
const FEITA_POR_FORA = 'feito por fora, registrado pela gerente'

const ABAS: AbaDoProcesso[] = ['ETAPAS', 'DOCUMENTOS', 'SIMULACOES', 'RETORNOS', 'HISTORICO']

/** O que o erro diz quando não tem texto próprio (`mensagemDoErroDoProcesso`). */
const NAO_REGISTROU = 'Não foi possível registrar. Tente de novo.'
const mensagemDaAcao = (e: unknown) => mensagemDoErroDoProcesso(e, NAO_REGISTROU)
/** Os erros que dizem que a tela está velha: ela relê (no envio, o diálogo fica aberto só se a ação continuar na tela e o erro não for terminal, `encerraOEnvio`). */
const TELA_VELHA = new Set([
	'TRANSICAO_DE_PROCESSO_INVALIDA',
	'NEGOCIACAO_ENCERRADA',
	'PROCESSO_NAO_ENCONTRADO',
	// os marcos da assinatura (task 03): outra aba já registrou, ou o envio espera o assinado
	'MARCO_JA_REGISTRADO',
	'FORMULARIO_NAO_LIBERADO',
	'ASSINADO_NAO_RECEBIDO',
])

/**
 * Os erros do "Refazer simulação" que nenhuma nova tentativa resolve e que não tiram a ação da leitura
 * (a negociação encerrada, o processo que sumiu): fecham o diálogo, e o erro fica sobre a tela.
 */
const ENCERRA_O_REFAZER = new Set(['NEGOCIACAO_ENCERRADA', 'PROCESSO_NAO_ENCONTRADO'])

function detalheDoRetorno(r: ProcessoLido['retornos'][number]): string {
	const rotulo = r.tipo === 'CONFORMIDADE' ? 'Em conformidade' : 'Não está em conformidade'
	if (r.resolvidoEm) return `${rotulo} · ${diaMes(r.recebidoEm)} · corrigida em ${diaMes(r.resolvidoEm)}`
	if (r.abrePendencia) return `${rotulo} · ${diaMes(r.recebidoEm)} · com o corretor`
	return `${rotulo} · ${diaMes(r.recebidoEm)}`
}

/**
 * C02 ligada à API. "Registrar envio externo" não tem formulário no pen (lacuna 8 da spec): abre o
 * `DialogoDeEnvio`, que valida protocolo e data antes de chamar a API e mostra o erro dela sem
 * fechar. "Avançar etapa" é a única transição manual que a API aceita (enviado → em análise).
 */
export function ProcessoCorrespondenteConectada({
	id,
	iniciais,
	daGerente = false,
}: {
	id: string
	iniciais: string
	/**
	 * A gerente abre a C02 desde 21/12 (pedido da Jhulyenne): o menu dela, o "Avançar para…" e o "Voltar para…", e as
	 * ações que ela faz no lugar do corretor. A leitura é a mesma; a API manda o que é dela.
	 */
	daGerente?: boolean
}) {
	const leitura = useProcessoDoCorrespondente(id)
	// Pelo router, e não por `window.location`: vindo da C04 sem recarregar, a tela nova renderiza
	// antes de o endereço mudar, e `window.location.search` ainda seria o da C04.
	const pedida = useSearchParams().get('aba') as AbaDoProcesso | null
	const [aba, setAba] = useState<AbaDoProcesso>(() => (pedida && ABAS.includes(pedida) ? pedida : 'ETAPAS'))
	/** Avançar, reenviar e o envio mexem na etapa: um duplo clique avançava duas (varredura de 28/09). */
	const andamento = useAcao(mensagemDaAcao)
	const [envio, setEnvio] = useState<EnvioDigitado | null>(null)
	/** O protocolo do envio feito por fora (revisão da #441); `null` com o diálogo fechado. */
	const [protocolo, setProtocolo] = useState<{ texto: string; salvando?: boolean; erro?: string } | null>(
		null,
	)
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const semAviso = useCallback(() => setAviso(null), [])
	/** O "Adicionar etapa" (task 67) escreve na negociação do processo e relê a C02 antes de fechar. */
	const adicionarEtapa = useAdicionarEtapa(
		leitura.estado === 'pronta' ? (leitura.dados.negociacaoId ?? null) : null,
		leitura.recarregar,
	)
	/**
	 * A análise de crédito (task 65): o POST relê a C02 antes de fechar o diálogo. O print (task 96) acima
	 * do limite da G05 nem sobe.
	 */
	const analise = useAnaliseDeCredito(
		id,
		leitura.recarregar,
		false,
		leitura.estado === 'pronta' ? leitura.dados.limiteDeArquivoMb : undefined,
	)
	/** O "Refazer simulação" (task 87): o motivo digitado, com o diálogo aberto; `null` fechado. */
	const [refazer, setRefazer] = useState<string | null>(null)
	/** O PDF assinado respondeu `ASSINADO_INEXISTENTE`: a releitura não tira o botão, isto tira. */
	const [assinadoIndisponivel, setAssinadoIndisponivel] = useState(false)
	/** Trava o segundo clique no mesmo instante: o estado `enviando` só chega na próxima renderização. */
	const outroEmVoo = useRef(false)
	/** O "Pedir documento" da aba Documentos (task 89): pedido sem arquivo, ou anexo com ele. */
	const [outro, setOutro] = useState<{
		nome: string
		descricao: string
		arquivo: File | null
		/** A vaga que uma tentativa com arquivo já abriu: a seguinte anexa nela (review da #222). */
		vagaId?: string
		enviando?: boolean
		erro?: string
	} | null>(null)
	/** O "Cancelar pedido" da aba Documentos (task 97): o pedido em confirmação, e a resposta da API. */
	const [cancelando, setCancelando] = useState<{
		id: string
		nome: string
		enviando?: boolean
		erro?: string
	} | null>(null)
	/** Trava o segundo clique no mesmo instante: o `enviando` só chega na próxima renderização. */
	const cancelamentoEmVoo = useRef(false)
	/** O correspondente escolhido para o processo sem nenhum (revisão da #441); `null` com o diálogo fechado. */
	const [atribuindo, setAtribuindo] = useState<{ escolhido: string; indo?: boolean; erro?: string } | null>(
		null,
	)
	/** A recusa da atribuição de tela velha (`CORRESPONDENTE_MUDOU`), com o diálogo fechado: já não há o que escolher. */
	const [atribuindoForaDoDialogo, setAtribuindoForaDoDialogo] = useState<string | undefined>()
	/** O "Avançar para…" e o "Voltar para…" da gerente (21/12). */
	const forcar = useForcarEtapa('processo_caixa', id, leitura.recarregarComResultado, texto =>
		setAviso({ texto, chave: Date.now() }),
	)
	const base = `/dwhub/financiamentos/${id}`
	const navbar = daGerente
		? { ...NAVBAR_DO_GERENTE, ativa: 'clientes' as const, iniciais }
		: { ativa: 'financiamentos' as const, iniciais, ...NAVBAR_DO_CORRESPONDENTE }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.C02}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const l = leitura.dados
	const agora = new Date()
	const complemento = complementosDasEtapas(l, agora)
	const etapa = rotuloNoCabecalho(l.processo.etapa, etapaBancaria(l.processo.etapa))

	async function agir(qual: AcaoDireta) {
		if (andamento.ocupada) return
		andamento.limparErro()
		// os dados do envio vêm antes, no diálogo: o anel só gira enquanto a API trabalha
		if (qual === 'REGISTRAR_ENVIO')
			return setEnvio({
				banco: bancoInicialDoEnvio(l.complemento.envio),
				protocolo: '',
				data: hojeDigitado(),
			})
		// no lugar do corretor (21/12): as rotas dele, que aceitam a gerente. O aviso diz só quem a API avisa (revisão
		// da #441): sem correspondente no processo, ou com alguém inativo, ele não aparece
		const avisados = l.forcar?.avisados ?? []
		const quem = quemEAvisado(avisados)
		const comAviso = (feito: string) =>
			quem ? `${feito} ${quem} ${avisados.length > 1 ? 'foram avisados' : 'foi avisado'}.` : feito
		const daGerenteNoLugar: Partial<Record<AcaoDireta, { caminho: string; aviso: string }>> = {
			REGISTRAR_ACEITE: { caminho: 'aceite', aviso: comAviso('Aceite registrado.') },
			REGISTRAR_ENTREVISTA: { caminho: 'entrevista', aviso: comAviso('Entrevista registrada.') },
			REGISTRAR_CONTRATO: { caminho: 'contrato-assinado', aviso: comAviso('Contrato registrado.') },
		}
		// o "Corrigido" no lugar do corretor (segunda revisão da #441): a rota dele, que aceita a gerente
		const correcao = l.retornos.find(r => r.abrePendencia && !r.resolvidoEm)
		if (qual === 'MARCAR_CORRIGIDO' && correcao) {
			const registrou = await andamento.executar(qual, () =>
				escreverEReler(`/processos-caixa/${id}/retornos/${correcao.id}/resolucao`, 'PATCH', {}),
			)
			if (registrou) {
				// o erro do avançar recusado pela correção sai junto (terceira revisão da #441); com outra correção aberta, a
				// etapa ainda não muda
				forcar.limparErroForaDoDialogo()
				const outras = l.retornos.filter(r => r.abrePendencia && !r.resolvidoEm).length > 1
				setAviso({
					texto: comAviso(
						outras
							? 'Correção marcada como feita. Ainda há outra correção aberta.'
							: 'Correção marcada como feita: a etapa já pode mudar.',
					),
					chave: Date.now(),
				})
			}
			return
		}
		const noLugar = daGerenteNoLugar[qual]
		if (noLugar) {
			const registrou = await andamento.executar(qual, () =>
				escreverEReler(`/processos-caixa/${id}/${noLugar.caminho}`, 'POST', {}),
			)
			if (registrou) setAviso({ texto: noLugar.aviso, chave: Date.now() })
			return
		}
		if (qual === 'REGISTRAR_ASSINADO_RECEBIDO') {
			const registrou = await andamento.executar(qual, () =>
				escreverEReler(`/processos-caixa/${id}/assinado-recebido`, 'POST', {}),
			)
			if (registrou)
				setAviso({
					texto: 'Assinado recebido registrado. O envio ao banco está liberado.',
					chave: Date.now(),
				})
			return
		}
		await andamento.executar(qual, () => escreverEReler(`/processos-caixa/${id}/etapa`, 'PATCH', {}))
	}

	/**
	 * Marco 2 da task 03: o PDF escolhido sobe em dois passos (`liberarFormulario`) e a tela relê. O
	 * arquivo errado se confere aqui, antes de subir, com o código que a API daria.
	 */
	async function liberar(arquivo: File) {
		if (andamento.ocupada) return
		andamento.limparErro()
		const problema = problemaDoFormulario(arquivo, l.limiteDeArquivoMb)
		const trocou = l.complemento.assinatura?.formularioEm != null
		const liberou = await andamento.executar('LIBERAR_FORMULARIO', async () => {
			if (problema) throw new ErroDaApi(422, problema)
			try {
				await liberarFormulario(id, arquivo)
			} catch (e) {
				if (e instanceof ErroDaApi && e.codigo && TELA_VELHA.has(e.codigo)) void leitura.recarregar()
				throw e
			}
			await leitura.recarregar()
		})
		if (liberou)
			setAviso({
				texto: trocou
					? 'Formulário trocado. O corretor foi avisado.'
					: 'Formulário liberado. O corretor foi avisado para baixar e levar ao cliente.',
				chave: Date.now(),
			})
	}

	/**
	 * O PDF assinado que o corretor subiu (task 88): `POST /processos-caixa/:id/assinado/arquivo`, como o
	 * formulário — sem finalidade nem carimbo, e auditado. Baixa direto: é para mandar ao banco.
	 */
	async function baixarAssinado() {
		if (andamento.ocupada) return
		andamento.limparErro()
		await andamento.executar('BAIXAR_ASSINADO', async () => {
			try {
				const url = URL.createObjectURL(await baixarArquivo(caminhoDoAssinado(id), {}))
				const link = document.createElement('a')
				link.href = url
				link.download = 'formulario-assinado.pdf'
				link.click()
				setTimeout(() => URL.revokeObjectURL(url), 60_000)
			} catch (e) {
				// o arquivo sumiu: a leitura ainda vê a chave, então o botão sai daqui (review da #219)
				if (e instanceof ErroDaApi && e.codigo === 'ASSINADO_INEXISTENTE') setAssinadoIndisponivel(true)
				// o processo mudou: a releitura acerta a tela
				if (e instanceof ErroDaApi && (e.status === 404 || e.status === 409)) void leitura.recarregar()
				throw e
			}
		})
	}

	/** Escreve e relê. Se a API diz que a tela está velha, relê do mesmo jeito e devolve o erro. */
	async function escreverEReler(caminho: string, metodo: 'POST' | 'PATCH', corpo: unknown) {
		try {
			await chamarApi(caminho, { metodo, corpo })
		} catch (e) {
			if (e instanceof ErroDaApi && e.codigo && TELA_VELHA.has(e.codigo)) void leitura.recarregar()
			throw e
		}
		await leitura.recarregar()
	}

	/**
	 * O print da análise (task 96): baixa direto, com evento na API. Sumido do storage, o erro diz e a
	 * tela relê.
	 */
	async function baixarPrint() {
		if (andamento.ocupada) return
		andamento.limparErro()
		await andamento.executar('BAIXAR_PRINT', async () => {
			try {
				await baixarPrintDaAnalise(id)
			} catch (e) {
				if (e instanceof ErroDaApi && e.status === 404) void leitura.recarregar()
				throw e
			}
		})
	}

	/**
	 * O "Refazer simulação" (task 87): volta o processo à simulação, com o motivo, e relê. Recusado, o
	 * diálogo fica aberto com a recusa; se a releitura tirou a ação (outra aba já refez ou enviou), ele
	 * fecha com ela (`refazerAberto`), e o erro terminal que não a tira também o fecha.
	 */
	async function refazerSimulacao() {
		if (refazer === null || !refazer.trim() || andamento.ocupada) return
		let encerrou = false
		const refez = await andamento.executar('REFAZER_SIMULACAO', () =>
			escreverEReler(`/processos-caixa/${id}/simulacao/refazer`, 'POST', { motivo: refazer.trim() }).catch(
				e => {
					encerrou = e instanceof ErroDaApi && !!e.codigo && ENCERRA_O_REFAZER.has(e.codigo)
					throw e
				},
			),
		)
		if (!refez) {
			if (encerrou) setRefazer(null)
			return
		}
		setRefazer(null)
		setAviso({
			texto: 'O processo voltou para a simulação. Cadastre a nova; o corretor vai registrar outro aceite.',
			chave: Date.now(),
		})
	}

	/**
	 * Valida no diálogo; a API só é chamada com protocolo e data que ela aceita. Salvo, relê e fecha.
	 * Recusado por um erro que nenhuma nova tentativa resolve (`encerraOEnvio`), fecha também, e o erro
	 * fica sobre a tela.
	 */
	async function registrarEnvio() {
		if (!envio || andamento.ocupada) return
		const pedido = corpoDoEnvio(envio.protocolo, envio.data, envio.banco)
		if ('erro' in pedido)
			return setEnvio({ ...envio, erroNoCampo: { campo: pedido.campo, texto: pedido.erro } })
		let encerrou = false
		const registrou = await andamento.executar('REGISTRAR_ENVIO', () =>
			escreverEReler(`/processos-caixa/${id}/envio`, 'POST', pedido.corpo).catch(e => {
				encerrou = encerraOEnvio(e)
				throw e
			}),
		)
		if (!registrou) {
			if (encerrou) setEnvio(null)
			return
		}
		setEnvio(null)
		setAviso({ texto: `Envio registrado com o protocolo ${pedido.corpo.protocolo}.`, chave: Date.now() })
	}

	/**
	 * O diálogo só fica aberto enquanto a tela oferece o envio. Se a API disse que o processo andou
	 * (outra aba já registrou) e a releitura tirou a ação, ele fecha e o erro fica sobre a tela relida:
	 * "confira" com o modal por cima não dá para seguir, e o botão dele só falharia de novo.
	 */
	const envioAberto = envio && l.acoes.includes('REGISTRAR_ENVIO') ? envio : null

	/** Só com a API que já manda a negociação e diz que ela recebe anotação; o diálogo some com a ação. */
	const podeAnotar = Boolean(l.negociacaoId && l.podeAnotar)

	/**
	 * O "Pedir documento" (task 89): sem arquivo, o pedido vai ao corretor, que é avisado e o tem na fila;
	 * com arquivo, o documento já entra para revisão, como os que o corretor anexa.
	 */
	const enviarOutro = async (negociacaoId: string, limiteMb: number) => {
		if (!outro || outro.enviando || outroEmVoo.current) return
		if (outro.arquivo) {
			const invalido = erroDoArquivo(outro.arquivo, limiteMb)
			if (invalido) return setOutro({ ...outro, erro: invalido })
		}
		setOutro({ ...outro, enviando: true, erro: undefined })
		outroEmVoo.current = true
		try {
			await enviarDocumentoPersonalizado({
				negociacaoId,
				pedido: outro,
				arquivo: outro.arquivo,
				vagaId: outro.vagaId,
				aoAbrirVaga: vagaId => setOutro(atual => atual && { ...atual, vagaId }),
			})
			await leitura.recarregar()
			setOutro(null)
			setAviso({
				texto: outro.arquivo
					? `${outro.nome.trim()} anexado. Ele está na lista para revisar.`
					: `Pedido registrado: ${outro.nome.trim()}. O corretor foi avisado.`,
				chave: Date.now(),
			})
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
	 * Cancela o pedido confirmado (task 97). Fecha o diálogo só depois de reler, para a linha não piscar; a
	 * recusa que diz que a tela está velha (já tem arquivo, sumiu) também fecha e relê.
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
		} catch (e) {
			if (encerraOCancelamento(e)) {
				await encerrarCancelamentoRecusado(e, {
					recarregar: leitura.recarregarComResultado,
					fechar: () => setCancelando(null),
					avisar: texto => setAviso({ texto, chave: Date.now() }),
				})
				return
			}
			setCancelando({ ...cancelando, enviando: false, erro: mensagemDoCancelamento(e) })
		} finally {
			cancelamentoEmVoo.current = false
		}
	}
	/** A ação vem da API; se a releitura a tirar (outra pessoa registrou), o diálogo some com ela. */
	const podeAnalisar = l.acoes.includes('REGISTRAR_ANALISE_DE_CREDITO')
	/** A análise registrada, com a descrição e o print (task 96) quando a API os manda. */
	const credito = l.complemento.credito ?? null
	/** O mesmo para o "Refazer simulação": sem a ação na leitura, o diálogo não fica aberto. */
	const refazerAberto = refazer !== null && l.acoes.includes('REFAZER_SIMULACAO') ? refazer : null

	const destinos = l.forcar ?? { avancar: [], voltar: [] }
	const abrirForcar = (direcao: 'AVANCAR' | 'VOLTAR') => () => {
		andamento.limparErro()
		// a etapa que a tela mostra vai no corpo: a API recusa se ela já for outra (revisão da #441)
		forcar.abrir(direcao, {
			de: l.processo.etapa,
			temCredito: credito !== null,
			pedemEnvio: destinos.pedemEnvio ?? [],
			avisados: destinos.avisados ?? [],
		})
	}
	/** Revisão da #441: o envio feito por fora sem protocolo se completa aqui, pela rota própria. */
	async function registrarProtocolo() {
		if (!protocolo || protocolo.salvando) return
		setProtocolo({ ...protocolo, salvando: true, erro: undefined })
		try {
			await chamarApi(`/processos-caixa/${id}/envio/protocolo`, {
				metodo: 'POST',
				corpo: { protocolo: protocolo.texto.trim() },
			})
			await leitura.recarregar()
			setProtocolo(null)
			setAviso({ texto: `Protocolo ${protocolo.texto.trim()} registrado.`, chave: Date.now() })
		} catch (e) {
			void leitura.recarregar()
			setProtocolo({
				...protocolo,
				salvando: false,
				erro: mensagemDoErroDoProcesso(e, 'Não deu para registrar o protocolo.'),
			})
		}
	}
	/** Revisão da #441: o processo sem correspondente ganha um pela redistribuição da equipe, pela negociação. */
	const semCorrespondente = daGerente && l.correspondente === null && l.negociacaoId !== undefined
	async function atribuirCorrespondente() {
		if (!atribuindo?.escolhido || atribuindo.indo || !l.negociacaoId) return
		setAtribuindo({ ...atribuindo, indo: true, erro: undefined })
		try {
			await chamarApi('/equipe/redistribuicao', {
				metodo: 'POST',
				corpo: corpoDaAtribuicao(l.negociacaoId, atribuindo.escolhido),
			})
			await leitura.recarregar()
			const nome = l.correspondentes?.find(c => c.id === atribuindo.escolhido)?.nome ?? 'O correspondente'
			setAtribuindo(null)
			setAviso({ texto: `${nome} agora cuida deste processo.`, chave: Date.now() })
		} catch (e) {
			void leitura.recarregar()
			if (e instanceof ErroDaApi && e.codigo === 'CORRESPONDENTE_MUDOU') {
				setAtribuindo(null)
				setAtribuindoForaDoDialogo(mensagemDoErroDoProcesso(e, 'Não deu para atribuir.'))
				return
			}
			setAtribuindo({
				...atribuindo,
				indo: false,
				erro: mensagemDoErroDoProcesso(e, 'Não deu para atribuir.'),
			})
		}
	}

	const mudarEnvio = (campo: CampoDoEnvio, valor: string) => {
		if (!envio) return
		andamento.limparErro()
		setEnvio(editarEnvio(envio, campo, valor))
	}

	return (
		<>
			<Processo
				iniciaisUsuario={iniciais}
				daGerente={daGerente}
				aoAvancarPara={
					daGerente && destinos.avancar.length > 0 && !andamento.ocupada ? abrirForcar('AVANCAR') : undefined
				}
				aoVoltarPara={
					daGerente && destinos.voltar.length > 0 && !andamento.ocupada ? abrirForcar('VOLTAR') : undefined
				}
				bloqueioDoForcar={daGerente && l.forcar?.bloqueio ? BLOQUEIO_DO_FORCAR[l.forcar.bloqueio] : undefined}
				aoRegistrarProtocolo={!andamento.ocupada ? () => setProtocolo({ texto: '' }) : undefined}
				aoAtribuirCorrespondente={
					semCorrespondente && !andamento.ocupada
						? () => {
								setAtribuindoForaDoDialogo(undefined)
								setAtribuindo({ escolhido: '' })
							}
						: undefined
				}
				perfilHref={daGerente ? undefined : NAVBAR_DO_CORRESPONDENTE.perfilHref}
				perfilRotulo={daGerente ? undefined : NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
				processo={{
					titulo: [l.processo.cliente, l.processo.protocolo].filter(Boolean).join(' · '),
					iniciais: iniciaisDe(l.processo.cliente),
					situacao: {
						rotulo: `${etapa.rotulo} ${diasNaEtapa(l.processo.naEtapaDesdeEm, agora)}`,
						tom: etapa.tom,
					},
					dados: dadosDoProcesso(l.processo),
					cliente: l.processo.cliente,
					corretor: l.processo.corretor,
					whatsappDoCliente: l.processo.clienteWhatsapp ?? null,
					whatsappDoCorretor: l.processo.corretorWhatsapp ?? null,
				}}
				acoes={acoesNaTela(l.acoes, assinadoIndisponivel)}
				financeiro={l.financeiro ?? null}
				contagem={l.contagem}
				abaAtiva={aba}
				aoTrocarAba={setAba}
				historico={aba === 'HISTORICO' ? <HistoricoConectada de="processos" id={id} /> : undefined}
				etapas={comAnotacoes(
					l.etapas.map(e => ({
						passo: {
							titulo: TITULO_DA_ETAPA[e.etapa],
							detalhe: e.porFora
								? [e.em ? diaMes(e.em) : null, FEITA_POR_FORA].filter(Boolean).join(' · ')
								: detalheDaEtapa(e, complemento[e.etapa]),
							estado: e.estado,
						},
						em: e.em,
					})),
					l.anotacoes,
				)}
				aoAdicionarEtapa={
					podeAnotar && !andamento.ocupada
						? () => {
								andamento.limparErro()
								adicionarEtapa.abrir()
							}
						: undefined
				}
				retornos={l.retornos.map(r => ({
					id: r.id,
					tipo: r.tipo,
					titulo: r.descricao,
					detalhe: detalheDoRetorno(r),
				}))}
				documentos={[
					...l.documentos.map(d => ({
						id: d.id,
						// o personalizado (task 89) vai pelo nome que alguém deu a ele
						nome: d.nome ?? NOME_DO_DOCUMENTO[d.tipo] ?? d.tipo,
						situacao: d.situacao,
						href: `/dwhub/documentos/${d.id}`,
					})),
					...(l.pedidos ?? []).map(v => ({
						id: v.id,
						nome: v.nome,
						situacao: 'PEDIDO' as const,
						// task 97: a API manda `podeCancelar` só ao correspondente que pediu, sem arquivo nenhum
						aoCancelar: v.podeCancelar ? () => setCancelando({ id: v.id, nome: v.nome }) : undefined,
					})),
				]}
				aoPedirDocumento={
					l.podePedirDocumento && l.negociacaoId && !andamento.ocupada
						? () => setOutro({ nome: '', descricao: '', arquivo: null })
						: undefined
				}
				simulacoes={l.simulacoes.map(s => ({
					id: s.id,
					data: data(s.registradaEm),
					detalhe: resumoDaSimulacao(s),
					vigente: s.vigente,
				}))}
				hrefs={{
					retorno: `${base}/retorno`,
					simulacao: `${base}/simulacao`,
					pendencia: `${base}/retorno?tipo=INCONFORMIDADE&corretor=1`,
				}}
				aoAgir={agir}
				ocupada={andamento.ocupada as AcaoDireta | 'LIBERAR_FORMULARIO' | 'BAIXAR_ASSINADO' | null}
				aoLiberarFormulario={andamento.ocupada ? undefined : liberar}
				aoBaixarAssinado={baixarAssinado}
				formularioLiberado={l.complemento.assinatura?.formularioEm != null}
				aoRefazerSimulacao={
					l.acoes.includes('REFAZER_SIMULACAO') && !andamento.ocupada
						? () => {
								andamento.limparErro()
								setRefazer('')
							}
						: undefined
				}
				analiseDeCredito={
					credito && (credito.descricao || credito.temPrint)
						? {
								resumo: resumoDoCredito(credito),
								descricao: credito.descricao ?? null,
								aoBaixarPrint: credito.temPrint ? baixarPrint : undefined,
								baixandoPrint: andamento.ocupada === 'BAIXAR_PRINT',
							}
						: null
				}
				aoRegistrarCredito={
					podeAnalisar && !andamento.ocupada
						? () => {
								andamento.limparErro()
								analise.abrir()
							}
						: undefined
				}
			/>
			<AnimatePresence>
				{forcar.direcao ? (
					<DialogoDeForcarEtapa
						key="forcar"
						entidade="processo_caixa"
						id={id}
						subtitulo={`${l.processo.cliente} · ${l.processo.unidade}`}
						direcao={forcar.direcao}
						de={forcar.contexto?.de ?? l.processo.etapa}
						destinos={forcar.direcao === 'AVANCAR' ? destinos.avancar : destinos.voltar}
						temCredito={forcar.contexto?.temCredito}
						pedemEnvio={forcar.contexto?.pedemEnvio}
						avisados={forcar.contexto?.avisados ?? []}
						digitado={forcar.digitado}
						salvando={forcar.salvando}
						erro={forcar.erro}
						aoMudar={forcar.mudar}
						aoCancelar={forcar.fechar}
						aoSalvar={forcar.salvar}
					/>
				) : protocolo && l.acoes.includes('REGISTRAR_PROTOCOLO') ? (
					<DialogoDeProtocolo
						key="protocolo"
						subtitulo={`${l.processo.cliente} · ${l.processo.unidade}`}
						protocolo={protocolo.texto}
						salvando={protocolo.salvando}
						erro={protocolo.erro}
						aoMudar={texto => setProtocolo({ ...protocolo, texto, erro: undefined })}
						aoCancelar={() => {
							if (!protocolo.salvando) setProtocolo(null)
						}}
						aoSalvar={registrarProtocolo}
					/>
				) : atribuindo && semCorrespondente ? (
					<DialogoDeEscolha
						key="atribuir"
						icone={UserPlus}
						titulo="Atribuir correspondente"
						subtitulo={`${l.processo.cliente} · ${l.processo.unidade}`}
						campo={{ rotulo: 'Correspondente', icone: UserRound, vazio: 'Escolha o correspondente' }}
						opcoes={(l.correspondentes ?? []).map(c => ({ valor: c.id, rotulo: c.nome }))}
						escolhido={atribuindo.escolhido}
						semOpcoes="Não há correspondente ativo na equipe. Convide um em Equipe."
						erro={atribuindo.erro}
						primario={{ rotulo: 'Atribuir', icone: UserPlus }}
						indo={atribuindo.indo}
						aoEscolher={escolhido => setAtribuindo({ ...atribuindo, escolhido, erro: undefined })}
						aoCancelar={() => {
							if (!atribuindo.indo) setAtribuindo(null)
						}}
						aoConfirmar={atribuirCorrespondente}
					/>
				) : analise.aberto && podeAnalisar ? (
					<DialogoDeAnaliseDeCredito
						key="analise"
						subtitulo={`${l.processo.cliente} · ${l.processo.unidade}`}
						resultado={analise.resultado}
						condicao={analise.condicao}
						salvando={analise.salvando}
						erro={analise.erro}
						aoEscolher={analise.escolher}
						aoMudarCondicao={analise.mudarCondicao}
						comAnexos={l.acoes.includes('ANEXOS_DA_ANALISE')}
						descricao={analise.descricao}
						aoMudarDescricao={analise.mudarDescricao}
						print={analise.print}
						aoEscolherPrint={analise.escolherPrint}
						aoCancelar={analise.fechar}
						aoSalvar={async () => {
							const texto = await analise.salvar()
							if (texto) setAviso({ texto, chave: Date.now() })
						}}
					/>
				) : adicionarEtapa.aberto && podeAnotar ? (
					<DialogoDeAnotacao
						key="anotacao"
						subtitulo={`${l.processo.cliente} · ${l.processo.unidade}`}
						texto={adicionarEtapa.texto}
						salvando={adicionarEtapa.salvando}
						erro={adicionarEtapa.erro}
						aoMudarTexto={adicionarEtapa.mudarTexto}
						aoCancelar={adicionarEtapa.fechar}
						aoSalvar={async texto => {
							if (await adicionarEtapa.salvar(texto)) setAviso({ texto: ETAPA_ADICIONADA, chave: Date.now() })
						}}
					/>
				) : refazerAberto !== null ? (
					<DialogoDeMotivo
						key="refazer"
						icone={RotateCcw}
						tom="warn"
						titulo="Refazer simulação"
						subtitulo={`${l.processo.cliente} · ${l.processo.unidade}`}
						acao={{ rotulo: 'Refazer simulação', icone: RotateCcw }}
						texto="O processo volta para a simulação. O aceite do cliente e o formulário liberado deixam de valer: cadastre a simulação nova, e o corretor registra outro aceite."
						motivo={refazerAberto}
						enviando={andamento.ocupada === 'REFAZER_SIMULACAO'}
						erro={andamento.erro}
						aoMudarMotivo={motivo => {
							andamento.limparErro()
							setRefazer(motivo)
						}}
						aoCancelar={() => {
							andamento.limparErro()
							setRefazer(null)
						}}
						aoConfirmar={refazerSimulacao}
					/>
				) : cancelando ? (
					<DialogoDeCancelarPedido
						key="cancelar-pedido"
						nome={cancelando.nome}
						enviando={cancelando.enviando}
						erro={cancelando.erro}
						aoVoltar={() => setCancelando(null)}
						aoConfirmar={confirmarCancelamento}
					/>
				) : outro && l.negociacaoId ? (
					<DialogoDoDocumentoPersonalizado
						key="outro"
						subtitulo={`${l.processo.cliente} · ${l.processo.unidade}`}
						nome={outro.nome}
						descricao={outro.descricao}
						arquivo={outro.arquivo?.name ?? null}
						vagaAberta={Boolean(outro.vagaId)}
						limiteDeArquivoMb={l.limiteDeArquivoMb}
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
						aoConfirmar={() => enviarOutro(l.negociacaoId as string, l.limiteDeArquivoMb)}
					/>
				) : envioAberto ? (
					<DialogoDeEnvio
						key="envio"
						banco={envioAberto.banco}
						protocolo={envioAberto.protocolo}
						data={envioAberto.data}
						erroNoCampo={envioAberto.erroNoCampo}
						erro={andamento.erro}
						salvando={andamento.ocupada === 'REGISTRAR_ENVIO'}
						aoMudarBanco={b => mudarEnvio('banco', b)}
						aoMudarProtocolo={p => mudarEnvio('protocolo', p)}
						aoMudarData={d => mudarEnvio('data', mascararData(d))}
						aoCancelar={() => {
							andamento.limparErro()
							setEnvio(null)
						}}
						aoSalvar={registrarEnvio}
					/>
				) : (
					<ErroFlutuante
						key="erro"
						texto={
							andamento.erro ??
							adicionarEtapa.erroForaDoDialogo ??
							analise.erroForaDoDialogo ??
							forcar.erroForaDoDialogo ??
							atribuindoForaDoDialogo
						}
					/>
				)}
			</AnimatePresence>
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={semAviso} />
		</>
	)
}
