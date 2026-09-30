'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { comecarAtividade } from '@/lib/hub/atividade'
import { rotuloDaOrigem } from '@/lib/hub/cadastroDeLead'
import {
	avisoDoEnvio,
	type CorretorParaEnviar,
	corretoresQueCasam,
	type EnvioNaLinha,
	envioComLinhaVelha,
	mensagemDoEnvio,
	podeEnviarAgora,
	rotuloDoEnvio,
	textoDoEnvio,
} from '@/lib/hub/envioDoLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { duracaoDesde } from '@/lib/hub/formatar'
import {
	caminhoDosLeadsDoGerente,
	detalhesDosIndicadores,
	type EstadoNaFilaDoGerente,
	type FiltrosDosLeads,
	type IndicadoresDosLeads,
	lerFiltrosDosLeads,
	rotaDosLeads,
	subtituloDaFila,
	textoDoCampoDeBusca,
	vazioDaFila,
} from '@/lib/hub/leadsDoGerente'
import { useAgoraDoServidor } from '@/lib/hub/useAgora'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { LeadsParaRecuperar } from '../Leads'
import { NAVBAR_DO_GERENTE } from '../navbar'

/** O que `GET /hub/gerente/leads` devolve (LeadsDoGerenteOutputSchema, na API). */
interface LeadsLidos {
	indicadores: IndicadoresDosLeads
	prazoDeContatoDias: number
	contagem: Record<'TODOS' | EstadoNaFilaDoGerente, number>
	corretores: { id: string; nome: string }[]
	leads: {
		id: string
		/** Nulo no lead da página de captura (task 60), que chega antes do CPF. */
		clienteId: string | null
		cliente: string
		cpf: string | null
		corretor: string | null
		/** O id do responsável (task 63); a API de antes não manda. */
		corretorId?: string | null
		motivoDoBloqueio: null
		esperandoDesdeEm: string | Date
		estado: EstadoNaFilaDoGerente
		vencendoOPrazo: boolean
		/** `OrigemDoLead`, do "Novo lead" do Hub. */
		origem: string | null
		/** Task 63; a API de antes não manda os dois: sem eles, a linha fica sem "Enviar". */
		envio?: EnvioNaLinha | null
		podeEnviar?: boolean
	}[]
	/** Os corretores ativos para o "Enviar lead" (task 63); a API de antes não manda. */
	paraEnviar?: CorretorParaEnviar[]
	/** O relógio da leitura (review da #189): o prazo do envio conta dele; a API de antes não manda. */
	agora?: string | Date
}

/** O "Enviar lead" aberto: o lead, a busca e o corretor escolhido. */
interface EnvioAberto {
	leadId: string
	busca: string
	escolhido: string | null
	erro?: string
}

/** A busca vai à URL (e à API) quando a digitação para, não a cada tecla. */
const ESPERA_DA_BUSCA_MS = 300

/**
 * A02 do Gerente ligada à API (task 53). Aba, corretor e busca moram na URL; a troca mantém a tela e
 * a barra do topo avisa (`manterAoTrocar`), como nas outras listas.
 */
export function LeadsDoGerenteConectada({ iniciais }: { iniciais: string }) {
	const router = useRouter()
	const filtros = lerFiltrosDosLeads(useSearchParams())
	const [texto, setTexto] = useState(filtros.busca)
	const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
	useEffect(() => () => clearTimeout(espera.current), [])

	/**
	 * Os filtros da URL de agora, e não os do render em que a busca foi agendada: a aba trocada nos
	 * 300 ms da espera sumia quando a busca chegava à URL (review da task 53).
	 */
	const atuais = useRef(filtros)
	atuais.current = filtros

	const trocar = (mudanca: Partial<FiltrosDosLeads>) =>
		// sem rolar para o topo: quem troca a aba está olhando a lista
		router.replace(rotaDosLeads({ ...atuais.current, ...mudanca }), { scroll: false })

	const buscar = (novo: string) => {
		setTexto(novo)
		clearTimeout(espera.current)
		espera.current = setTimeout(() => {
			espera.current = undefined
			trocar({ busca: novo })
		}, ESPERA_DA_BUSCA_MS)
	}

	// O "voltar" do navegador troca a busca da URL: o campo acompanha, se ninguém está digitando.
	useEffect(() => {
		if (espera.current === undefined) setTexto(atual => textoDoCampoDeBusca(atual, filtros.busca))
	}, [filtros.busca])

	const leitura = useLeitura<LeadsLidos>(caminhoDosLeadsDoGerente(filtros), { manterAoTrocar: true })
	const navbar = { ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais }
	/**
	 * O prazo do envio (5 min) anda na tela: o "Enviar" volta quando ele passa, sem esperar a releitura.
	 * Contado do `agora` do servidor, e não do relógio do aparelho (review da #189).
	 */
	const agora = useAgoraDoServidor(leitura.estado === 'pronta' ? leitura.dados.agora : undefined, 5_000)
	const [envio, setEnvio] = useState<EnvioAberto | null>(null)
	const [enviando, setEnviando] = useState(false)
	const emAndamento = useRef(false)
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const [erroNaTela, setErroNaTela] = useState<string | undefined>()
	const limparAviso = useCallback(() => setAviso(null), [])

	/**
	 * O diálogo só vale com o lead ainda na fila e sem envio aguardando: relida a lista (por outro Gerente,
	 * pelo intervalo), um lead que saiu dela ou ganhou envio fecha o diálogo com o aviso, em vez de oferecer
	 * um "Enviar" que dá 409 — e em vez de o diálogo voltar sozinho quando o lead voltar a poder.
	 */
	const doEnvio =
		envio && leitura.estado === 'pronta' ? leitura.dados.leads.find(l => l.id === envio.leadId) : undefined
	const envioVale =
		!!doEnvio &&
		doEnvio.podeEnviar !== undefined &&
		podeEnviarAgora({ podeEnviar: doEnvio.podeEnviar, envio: doEnvio.envio ?? null }, agora)
	const fechaSozinho = !!envio && leitura.estado === 'pronta' && !envioVale && !enviando
	useEffect(() => {
		if (!fechaSozinho) return
		setEnvio(null)
		setErroNaTela('Este lead mudou: saiu da fila ou já foi enviado a um corretor.')
	}, [fechaSozinho])

	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A02}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { indicadores, contagem, corretores, leads, prazoDeContatoDias } = leitura.dados
	const paraEnviar = leitura.dados.paraEnviar ?? []
	const detalhes = detalhesDosIndicadores(indicadores)
	const escolhido = corretores.find(c => c.id === filtros.corretor)
	const abrirEnvio = (leadId: string) => {
		setErroNaTela(undefined)
		setEnvio({ leadId, busca: '', escolhido: null })
	}
	const fecharEnvio = () => setEnvio(null)

	/**
	 * Enviou: relê a A02 e só então fecha, com o aviso (fechado antes, a linha velha ficava com "Enviar" por
	 * uma ida à API). Recusa de linha velha relê, fecha e deixa o erro sobre a lista; o resto (corretor
	 * inativo, já responsável) relê e fica no diálogo, para escolher outro.
	 */
	const confirmarEnvio = async () => {
		if (!envio?.escolhido || !doEnvio || emAndamento.current) return
		const corretor = paraEnviar.find(c => c.id === envio.escolhido)
		emAndamento.current = true
		setEnviando(true)
		const terminar = comecarAtividade()
		try {
			await chamarApi(`/leads/${envio.leadId}/envios`, {
				metodo: 'POST',
				corpo: { corretorId: envio.escolhido },
			})
			await leitura.recarregar()
			setEnvio(null)
			setAviso({ texto: avisoDoEnvio(corretor?.nome ?? 'o corretor'), chave: Date.now() })
		} catch (falha) {
			const texto = mensagemDoEnvio(falha)
			await leitura.recarregar()
			if (envioComLinhaVelha(falha)) {
				setEnvio(null)
				setErroNaTela(texto)
			} else {
				setEnvio(atual => (atual ? { ...atual, erro: texto } : atual))
			}
		} finally {
			terminar()
			emAndamento.current = false
			setEnviando(false)
		}
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<LeadsParaRecuperar
				iniciais={iniciais}
				naFila={{ valor: indicadores.naFila, detalhe: detalhes.naFila }}
				contatoPendente={{ valor: indicadores.contatoPendente, detalhe: detalhes.contatoPendente }}
				recuperadosNoMes={{ valor: indicadores.recuperadosNoMes, detalhe: detalhes.recuperadosNoMes }}
				contagem={contagem}
				abaAtiva={filtros.estado ?? 'TODOS'}
				aoTrocarAba={aba => trocar({ estado: aba === 'TODOS' ? null : aba })}
				corretores={[
					{ id: '', rotulo: 'Todos os corretores' },
					...corretores.map(c => ({ id: c.id, rotulo: c.nome })),
				]}
				corretorEscolhido={
					filtros.corretor ? (escolhido?.nome ?? 'Corretor escolhido') : 'Todos os corretores'
				}
				aoFiltrarCorretor={id => trocar({ corretor: id || null })}
				busca={texto}
				aoBuscar={buscar}
				subtituloDaFila={subtituloDaFila(prazoDeContatoDias)}
				vazio={vazioDaFila(filtros)}
				leads={leads.map(l => ({
					id: l.id,
					nome: l.cliente,
					href: l.clienteId ? `/dwhub/clientes/${l.clienteId}` : null,
					cpf: l.cpf ?? '—',
					// O domínio não guarda o motivo do bloqueio; ver a lacuna na spec.
					motivo: l.motivoDoBloqueio ?? '—',
					corretor: l.corretor ?? '—',
					espera: duracaoDesde(new Date(l.esperandoDesdeEm), agora),
					estado: l.estado,
					vencendoOPrazo: l.vencendoOPrazo,
					origem: rotuloDaOrigem(l.origem),
					envio: textoDoEnvio(l.envio ?? null, agora),
					// a API de antes não diz se pode: sem o campo, sem a ação
					acaoDeEnvio:
						l.podeEnviar !== undefined &&
						paraEnviar.length > 0 &&
						podeEnviarAgora({ podeEnviar: l.podeEnviar, envio: l.envio ?? null }, agora)
							? rotuloDoEnvio(l.corretorId ?? null)
							: null,
				}))}
				aoEnviar={abrirEnvio}
				enviando={enviando && envio ? envio.leadId : null}
				envio={
					envio && doEnvio && envioVale
						? {
								titulo: doEnvio.corretorId ? 'Redistribuir lead' : 'Enviar lead',
								subtitulo: doEnvio.corretor
									? `${doEnvio.cliente} · hoje com ${doEnvio.corretor}`
									: `${doEnvio.cliente} · sem corretor`,
								busca: envio.busca,
								opcoes: corretoresQueCasam(paraEnviar, envio.busca, doEnvio.corretorId ?? null),
								escolhido: envio.escolhido,
								semOpcoes: envio.busca.trim()
									? 'Nenhum corretor ativo com esse nome ou e-mail.'
									: 'Não há outro corretor ativo na equipe.',
								enviando,
								erro: envio.erro,
								aoBuscar: busca =>
									setEnvio(atual => (atual ? { ...atual, busca, escolhido: null, erro: undefined } : atual)),
								aoEscolher: id =>
									setEnvio(atual => (atual ? { ...atual, escolhido: id, erro: undefined } : atual)),
								aoCancelar: fecharEnvio,
								aoConfirmar: confirmarEnvio,
							}
						: undefined
				}
			/>
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={limparAviso} />
			<ErroFlutuante texto={erroNaTela} />
		</EsmaeceAoRecarregar>
	)
}
