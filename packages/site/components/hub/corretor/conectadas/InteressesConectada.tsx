'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { avisoDoSucesso } from '@/lib/hub/avisoDoSucesso'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import {
	acoesDaLinha,
	type EstadoDoInteresse,
	erroDoCancelamento,
	esperaAte,
	mensagemDaVisita,
	mensagemDoAtendimento,
	mensagemDoDesfecho,
	mensagemDoEncerramento,
	proximoInicioDeVisita,
	releDepoisDe,
} from '@/lib/hub/filaDeInteresses'
import { caminhoComFiltros, lerId, opcoesDaLeitura } from '@/lib/hub/filtrosNaUrl'
import { data as dataPorExtenso, esperaDesde, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { destinoDaNovaNegociacao } from '@/lib/hub/novaNegociacao'
import { detalheDoImovel } from '@/lib/hub/preferenciaDeAndar'
import { useAcao } from '@/lib/hub/useAcao'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import type { AcaoDaLinha, InteresseNaFila, SituacaoDoInteresse } from '../Interesses'
import { Interesses } from '../Interesses'
import type { ModoDaVisita } from '../Visita'
import { NAVBAR_DO_CORRETOR } from './navbar'

interface VisitaLida {
	id: string
	inicioEm: Date
	fimEm: Date
	local: string
}

/** O que `GET /hub/corretor/interesses` devolve (InteressesDoCorretorOutputSchema, na API). */
interface InteressesLidos {
	novos: number
	/** Opcional só enquanto a API de antes do deploy não manda (`opcoesDaLeitura`). */
	empreendimentos?: { id: string; nome: string }[]
	interesses: {
		id: string
		clienteId: string
		cliente: string
		/** "Reserva do Vale · T2 · 411", ou "Reserva do Vale · Térreo" sem unidade (task 93). */
		unidade: string
		unidadeId: string | null
		metragem: string | null
		valor: string | null
		desdeEm: Date
		estado: EstadoDoInteresse
		visita: VisitaLida | null
	}[]
}

const SITUACAO: Record<EstadoDoInteresse, SituacaoDoInteresse> = {
	RECEBIDO: 'AGUARDANDO_CONTATO',
	CONTATO_REALIZADO: 'CONTATO_FEITO',
	VISITA_AGENDADA: 'CONTATO_FEITO',
	UNIDADE_ESCOLHIDA: 'CLIENTE_ESCOLHEU',
	CONVERTIDO: 'CONVERTIDO',
	NAO_SELECIONADO: 'NAO_SELECIONADO',
}

/** "05/09/2026" e "15:00" como instante, em Fortaleza (UTC−3, sem horário de verão). */
function instante(dia: string, hora: string): Date | null {
	const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dia.trim())
	const h = /^(\d{2}):(\d{2})$/.exec(hora.trim())
	if (!d || !h) return null
	const [, DD, MM, AAAA] = d.map(Number) as [number, number, number, number]
	const [, hh, mm] = h.map(Number) as [number, number, number]
	const quando = new Date(Date.UTC(AAAA, MM - 1, DD, hh + 3, mm))
	return Number.isNaN(quando.getTime()) ? null : quando
}

/** "05/09/2026" e "15:00" de um instante, em Fortaleza. */
function partes(quando: Date): { dia: string; hora: string } {
	const f = new Intl.DateTimeFormat('pt-BR', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		timeZone: 'America/Fortaleza',
	}).formatToParts(quando)
	const p = (tipo: string) => f.find(x => x.type === tipo)?.value ?? ''
	return { dia: `${p('day')}/${p('month')}/${p('year')}`, hora: `${p('hour')}:${p('minute')}` }
}

/** "Sexta, 05/09 às 16:00 · Parque das Águas · T4 · 507" */
function quandoPorExtenso(visita: VisitaLida, unidade: string): string {
	const dia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'America/Fortaleza' }).format(
		visita.inicioEm,
	)
	const { dia: data, hora } = partes(visita.inicioEm)
	return `${dia.charAt(0).toUpperCase() + dia.slice(1)}, ${data.slice(0, 5)} às ${hora} · ${unidade}`
}

/** O diálogo de desfecho ou de encerrar aberto. Guarda o que o diálogo mostra: a releitura pode tirar a linha. */
type Outro =
	| { tipo: 'DESFECHO'; visitaId: string; detalhe: string }
	| { tipo: 'ENCERRAR'; interesseId: string; cliente: string; unidade: string }

/** B05, com os diálogos B06, B11 e B13. */
export function InteressesConectada({ iniciais }: { iniciais: string }) {
	const [encerrados, setEncerrados] = useState(false)
	const [aberto, setAberto] = useState<{ interesseId: string; modo: ModoDaVisita } | null>(null)
	const [dia, setDia] = useState('')
	const [hora, setHora] = useState('')
	const [local, setLocal] = useState('')
	const [texto, setTexto] = useState('')
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	const [outro, setOutro] = useState<Outro | null>(null)
	const [compareceu, setCompareceu] = useState<boolean | null>(null)
	const [enviandoOutro, setEnviandoOutro] = useState(false)
	const [erroDoOutro, setErroDoOutro] = useState<string | undefined>()
	/** A recusa de linha velha que fechou um diálogo, sobre a lista relida até a próxima ação. */
	const [erroDaTela, setErroDaTela] = useState<string | undefined>()
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const limparAviso = useCallback(() => setAviso(null), [])
	/** A trava é uma ref: dois toques no mesmo tick passariam pelo estado antes de ele mudar. */
	const travaDoOutro = useRef(false)
	/** "Atender" avança o interesse: um duplo clique avançava duas vezes (varredura de 28/09). */
	const andamento = useAcao(mensagemDoAtendimento)

	/** O seletor "Todos os empreendimentos" mora na URL (`?empreendimento=`, task 20) e vai à API. */
	const { consulta, trocar } = useFiltrosNaUrl()
	const empreendimentoId = lerId(consulta, 'empreendimento')
	const leitura = useLeitura<InteressesLidos>(
		caminhoComFiltros('/hub/corretor/interesses', {
			encerrados: encerrados ? 'true' : null,
			empreendimentoId,
		}),
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)
	/**
	 * O relógio da linha (`acoesDaLinha`) nasce no render, e esta leitura não relê sozinha: um render na hora em
	 * que a próxima visita começa troca o Cancelar por Registrar desfecho sem F5 nem clique (review do Codex na
	 * #276). O `setTimeout` tem teto (`esperaAte`): acordado antes, confere a hora e espera de novo.
	 */
	const [, setRelogio] = useState(0)
	const inicioDaProxima =
		leitura.estado === 'pronta'
			? (proximoInicioDeVisita(
					leitura.dados.interesses.map(i => i.visita),
					new Date(),
				)?.getTime() ?? null)
			: null
	useEffect(() => {
		if (inicioDaProxima === null) return
		let espera: ReturnType<typeof setTimeout> | undefined
		const armar = () => {
			espera = setTimeout(
				() => (Date.now() < inicioDaProxima ? armar() : setRelogio(n => n + 1)),
				esperaAte(new Date(inicioDaProxima), new Date()),
			)
		}
		armar()
		return () => clearTimeout(espera)
	}, [inicioDaProxima])
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.B11}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { novos, interesses } = leitura.dados
	const agora = new Date()
	const escolhido = interesses.find(i => i.id === aberto?.interesseId)

	const descrever = (i: InteressesLidos['interesses'][number]) => `${i.unidade} · ${detalheDoImovel(i)}`

	const fechar = () => {
		setAberto(null)
		setTexto('')
		setErro(undefined)
	}

	const abrir = (interesseId: string, modo: ModoDaVisita) => {
		const alvo = interesses.find(i => i.id === interesseId)
		const inicio = alvo?.visita?.inicioEm
		const { dia: d, hora: h } = inicio ? partes(inicio) : { dia: '', hora: '' }
		setDia(d)
		setHora(h)
		setLocal(alvo?.visita?.local ?? '')
		setTexto('')
		setErro(undefined)
		setAberto({ interesseId, modo })
	}

	const fecharOutro = () => {
		setOutro(null)
		setCompareceu(null)
		setErroDoOutro(undefined)
	}

	const agir = async (interesseId: string, acao: AcaoDaLinha['id']) => {
		setErroDaTela(undefined)
		if (acao === 'DESFECHO') {
			const alvo = interesses.find(i => i.id === interesseId)
			if (!alvo?.visita) return
			setCompareceu(null)
			setErroDoOutro(undefined)
			return setOutro({
				tipo: 'DESFECHO',
				visitaId: alvo.visita.id,
				detalhe: quandoPorExtenso(alvo.visita, alvo.unidade),
			})
		}
		if (acao === 'ENCERRAR') {
			const alvo = interesses.find(i => i.id === interesseId)
			if (!alvo) return
			setErroDoOutro(undefined)
			return setOutro({ tipo: 'ENCERRAR', interesseId, cliente: alvo.cliente, unidade: alvo.unidade })
		}
		if (acao === 'AGENDAR') return abrir(interesseId, 'AGENDAR')
		if (acao === 'REAGENDAR') return abrir(interesseId, 'REAGENDAR')
		if (acao === 'CANCELAR') return abrir(interesseId, 'CANCELAR')
		if (acao === 'INICIAR_NEGOCIACAO') {
			const alvo = interesses.find(i => i.id === interesseId)
			if (alvo) navegar(destinoDaNovaNegociacao(alvo.clienteId, alvo.id))
			return
		}
		const alvo = interesses.find(i => i.id === interesseId)
		await andamento.executar(`${interesseId}:${acao}`, async () => {
			try {
				// A etapa que a tela mostra: numa aba velha, a API recusa em vez de avançar de novo (item 21).
				await chamarApi(`/interesses/${interesseId}/etapa`, { metodo: 'PATCH', corpo: { de: alvo?.estado } })
			} finally {
				await leitura.recarregar()
			}
		})
	}

	/**
	 * Confirma o desfecho ou o encerramento. Feito: relê, fecha e avisa, dizendo se a lista não foi relida
	 * (`avisoDoSucesso`). Recusa de linha velha ou falha depois do commit (`releDepoisDe`): relê, fecha e
	 * deixa o texto sobre a lista relida (padrão do `confirmarLiberacao`; "Diálogo que sobrevive
	 * à ação que o abriu", #129). Outra recusa: o texto fica no diálogo, aberto. A trava só solta depois da
	 * releitura e do fechamento: um segundo toque durante a releitura mandava o POST de novo.
	 */
	const confirmarOutro = async () => {
		if (!outro || travaDoOutro.current) return
		if (outro.tipo === 'DESFECHO' && compareceu === null) return
		travaDoOutro.current = true
		setEnviandoOutro(true)
		setErroDoOutro(undefined)
		const mensagem = outro.tipo === 'DESFECHO' ? mensagemDoDesfecho : mensagemDoEncerramento
		try {
			try {
				if (outro.tipo === 'DESFECHO') {
					await chamarApi(`/visitas/${outro.visitaId}/desfecho`, { metodo: 'POST', corpo: { compareceu } })
				} else {
					await chamarApi(`/interesses/${outro.interesseId}/encerrar`, { metodo: 'POST' })
				}
			} catch (falha) {
				if (releDepoisDe(falha)) {
					// "A lista foi atualizada." só se a releitura deu certo (#226)
					const relida = await leitura.recarregarComResultado()
					fecharOutro()
					setErroDaTela(mensagem(falha, relida))
				} else {
					setErroDoOutro(mensagem(falha))
				}
				return
			}
			const relida = await leitura.recarregarComResultado()
			fecharOutro()
			setAviso({
				texto: avisoDoSucesso(
					outro.tipo === 'DESFECHO' ? 'Desfecho registrado.' : 'Interesse encerrado.',
					relida,
				),
				chave: Date.now(),
			})
		} finally {
			travaDoOutro.current = false
			setEnviandoOutro(false)
		}
	}

	const confirmar = async () => {
		if (!escolhido || !aberto) return
		setSalvando(true)
		setErro(undefined)
		try {
			if (aberto.modo === 'CANCELAR') {
				const invalido = erroDoCancelamento(texto)
				if (invalido) {
					setErro(invalido)
					return
				}
				await chamarApi(`/visitas/${escolhido.visita?.id}/cancelar`, {
					metodo: 'POST',
					corpo: { motivo: texto },
				})
			} else {
				const quando = instante(dia, hora)
				if (!quando) {
					setErro('Escreva a data como 05/09/2026 e a hora como 15:00.')
					return
				}
				if (aberto.modo === 'AGENDAR') {
					await chamarApi('/visitas', {
						metodo: 'POST',
						corpo: { interesseId: escolhido.id, inicioEm: quando, local, observacao: texto || null },
					})
				} else {
					await chamarApi(`/visitas/${escolhido.visita?.id}`, {
						metodo: 'PATCH',
						corpo: { inicioEm: quando, motivo: texto },
					})
				}
			}
			// fecha com a fila já relida, e não com a visita antiga por um instante
			await leitura.recarregar()
			fechar()
		} catch (falha) {
			if (releDepoisDe(falha)) {
				// A visita ou o interesse mudou em outra tela (404/409), ou a falha veio depois do commit e a ação pode
				// já estar gravada (o diálogo aberto oferecia repeti-la; revisão da PR B, task 101). O diálogo depende
				// da linha, que a releitura pode tirar ou deixar sem visita (e o Reagendar mandaria /visitas/undefined).
				// Fecha e deixa o texto na tela.
				const relida = await leitura.recarregarComResultado()
				fechar()
				setErroDaTela(mensagemDaVisita(falha, relida))
			} else {
				setErro(mensagemDaVisita(falha))
			}
		} finally {
			setSalvando(false)
		}
	}

	const linhas: InteresseNaFila[] = interesses.map(i => ({
		id: i.id,
		iniciais: iniciaisDe(i.cliente),
		cliente: i.cliente,
		unidade: descrever(i),
		quando: esperaDesde(i.desdeEm, agora),
		situacao: i.visita ? 'VISITA_MARCADA' : SITUACAO[i.estado],
		acoes: acoesDaLinha(i.estado, i.visita, agora),
	}))

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Interesses
				iniciais={iniciais}
				subtitulo={`${novos} ${novos === 1 ? 'novo' : 'novos'} · marcar interesse não bloqueia a unidade`}
				encerrados={encerrados}
				empreendimentos={opcoesDaLeitura(leitura.dados.empreendimentos)}
				empreendimentoId={empreendimentoId}
				aoFiltrarEmpreendimento={id => trocar({ empreendimento: id })}
				interesses={linhas}
				// as opções de empreendimento são as da lista aberta: a troca de lista limpa o filtro, senão
				// ele seguia valendo com o rótulo "Todos os empreendimentos" (review da #153)
				aoAlternarEncerrados={() => {
					setEncerrados(v => !v)
					trocar({ empreendimento: null })
				}}
				aoAgir={agir}
				ocupada={andamento.ocupada}
				desfecho={
					outro?.tipo === 'DESFECHO'
						? {
								detalhe: outro.detalhe,
								escolha: compareceu,
								enviando: enviandoOutro,
								erro: erroDoOutro,
								aoEscolher: setCompareceu,
								aoVoltar: fecharOutro,
								aoConfirmar: confirmarOutro,
							}
						: undefined
				}
				encerrar={
					outro?.tipo === 'ENCERRAR'
						? {
								cliente: outro.cliente,
								unidade: outro.unidade,
								enviando: enviandoOutro,
								erro: erroDoOutro,
								aoVoltar: fecharOutro,
								aoConfirmar: confirmarOutro,
							}
						: undefined
				}
				visita={
					escolhido && aberto
						? {
								modo: aberto.modo,
								titulo: aberto.modo === 'AGENDAR' ? 'Agendar visita' : `Visita de ${escolhido.cliente}`,
								detalhe:
									aberto.modo === 'AGENDAR'
										? `${escolhido.cliente} · ${escolhido.unidade}`
										: escolhido.visita
											? quandoPorExtenso(escolhido.visita, escolhido.unidade)
											: dataPorExtenso(escolhido.desdeEm),
								data: dia,
								hora,
								local,
								texto,
								salvando,
								erro,
								aoTrocarModo: modo => setAberto({ ...aberto, modo }),
								aoMudarData: setDia,
								aoMudarHora: setHora,
								aoMudarLocal: setLocal,
								aoEscrever: setTexto,
								aoVoltar: fechar,
								aoConfirmar: confirmar,
							}
						: undefined
				}
			/>
			<ErroFlutuante texto={erroDaTela ?? andamento.erro} />
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={limparAviso} />
		</EsmaeceAoRecarregar>
	)
}
