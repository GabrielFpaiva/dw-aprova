'use client'

import { PhoneCall } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { casaComABusca } from '@/lib/hub/buscaNaCarteira'
import {
	avisoDaNovaTentativa,
	CONSULTA_AINDA_PENDENTE,
	mensagemDaNovaTentativa,
	rotuloDaOrigem,
} from '@/lib/hub/cadastroDeLead'
import { mensagemDaLiberacao, mensagemDoContato } from '@/lib/hub/errosDoLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { dataHora, duracaoDesde } from '@/lib/hub/formatar'
import { useAcao } from '@/lib/hub/useAcao'
import { useBuscaNaUrl, useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { useAvisar } from '../../AvisoDoHub'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import type { AbaDeLeads, EstadoDoLead, LeadDoCorretor } from '../Leads'
import { LeadsDoCorretor } from '../Leads'
import { NAVBAR_DO_CORRETOR } from './navbar'

/** O que `GET /hub/corretor/leads` devolve (LeadsDoCorretorOutputSchema, na API). */
interface LeadsLidos {
	contagem: Record<AbaDeLeads, number>
	leads: {
		id: string
		clienteId: string
		cliente: string
		cpf: string
		motivoDoBloqueio: string | null
		esperandoDesdeEm: Date
		estado: EstadoDoLead
		podeLiberar: boolean
		proximoContato: EstadoDoLead | null
		/** A análise de crédito do cadastro sem resposta (task 18). */
		creditoPendente: boolean
		/** O que o "Novo lead" guardou (`OrigemDoLead` e o texto livre); o lead do app não tem. */
		origem: string | null
		observacao: string | null
	}[]
}

/** O rótulo do botão de contato: reabrir é o que o corretor faz com o que ele mesmo encerrou. */
const rotuloDoContato = (estado: EstadoDoLead, proximo: EstadoDoLead | null) =>
	proximo === null ? null : estado === 'SEM_POSSIBILIDADE' ? 'Reabrir' : 'Registrar'

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const ESTADOS: readonly EstadoDoLead[] = [
	'NOVO',
	'CONTATO_PENDENTE',
	'CONTATO_REALIZADO',
	'EM_AVALIACAO',
	'RECUPERADO',
	'SEM_POSSIBILIDADE',
]

/** B02 e B03 ligadas à API. O status (aba e seletor) e a busca moram na URL (task 20). */
export function LeadsDoCorretorConectada({ iniciais, nome }: { iniciais: string; nome: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const aba: AbaDeLeads = lerFiltro(consulta, 'estado', ESTADOS) ?? 'TODOS'
	const busca = useBuscaNaUrl(consulta, trocar)
	const [liberando, setLiberando] = useState<string | null>(null)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	/** Registrar o contato avança o lead: um clique, um registro, com o anel no link. */
	const contato = useAcao(mensagemDoContato)
	/** O "Tentar de novo" da consulta de crédito: um clique, uma consulta, com o anel no link. */
	const novaTentativa = useAcao(mensagemDaNovaTentativa)
	const [aindaPendente, setAindaPendente] = useState<string | undefined>()
	const avisar = useAvisar()

	const leitura = useLeitura<LeadsLidos>(
		caminhoComFiltros('/hub/corretor/leads', { estado: aba === 'TODOS' ? null : aba }),
		{ manterAoTrocar: true },
	)
	const navbar = {
		ativa: 'leads' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Registrar contato', icone: PhoneCall },
	}

	const dados = leitura.estado === 'pronta' ? leitura.dados : null
	const agora = new Date()
	/**
	 * A busca é local: a fila é da carteira de um corretor só, vem inteira (sem limite de linhas) e
	 * cabe na tela. O texto fica na URL como os filtros.
	 */
	const linhas: LeadDoCorretor[] =
		dados?.leads
			.filter(l => casaComABusca(l.cliente, l.cpf, busca.texto))
			.map(l => ({
				id: l.id,
				nome: l.cliente,
				cpf: l.cpf,
				// O motivo que o domínio sabe é o da consulta de crédito (task 18); sem ele, travessão.
				motivo: l.motivoDoBloqueio ?? (l.creditoPendente ? 'Consulta de crédito pendente' : '—'),
				espera: duracaoDesde(l.esperandoDesdeEm, agora),
				estado: l.estado,
				podeLiberar: l.podeLiberar,
				contato: rotuloDoContato(l.estado, l.proximoContato),
				creditoPendente: l.creditoPendente,
				origem: rotuloDaOrigem(l.origem),
			})) ?? []

	if (!dados)
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.B02}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const escolhido = dados.leads.find(l => l.id === liberando)

	const fechar = () => {
		setLiberando(null)
		setMotivo('')
		setErro(undefined)
	}

	const confirmar = async () => {
		if (!escolhido) return
		setEnviando(true)
		setErro(undefined)
		try {
			await chamarApi(`/leads/${escolhido.id}/liberacao`, { metodo: 'POST', corpo: { motivo } })
			// fecha com a lista já relida: fechado antes, o lead liberado ficava na lista por um instante
			await leitura.recarregar()
			fechar()
		} catch (falha) {
			setErro(mensagemDaLiberacao(falha))
		} finally {
			setEnviando(false)
		}
	}

	const registrarContato = async (id: string) => {
		const lead = dados.leads.find(l => l.id === id)
		const proximo = lead?.proximoContato
		if (!proximo) return
		await contato.executar(id, async () => {
			await chamarApi(`/leads/${id}/contato`, { metodo: 'PATCH', corpo: { estado: proximo } })
			await leitura.recarregar()
		})
	}

	const tentarDeNovo = async (id: string) => {
		setAindaPendente(undefined)
		let credito: 'LIBERADO' | 'BLOQUEADO' | 'PENDENTE' = 'PENDENTE'
		const ok = await novaTentativa.executar(id, async () => {
			try {
				;({ credito } = await chamarApi<{ credito: typeof credito }>(`/leads/${id}/credito`, {
					metodo: 'POST',
				}))
			} catch (e) {
				// bureau desligado: a leitura troca o "Tentar de novo" pelo Liberar, que a mensagem manda usar
				if (e instanceof ErroDaApi && e.codigo === 'BUREAU_NAO_CONFIGURADO') await leitura.recarregar()
				throw e
			}
			await leitura.recarregar()
		})
		if (!ok) return
		const aviso = avisoDaNovaTentativa(credito)
		if (aviso) avisar(aviso)
		else setAindaPendente(CONSULTA_AINDA_PENDENTE)
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<LeadsDoCorretor
				iniciais={iniciais}
				subtitulo={`${plural(dados.contagem.TODOS, 'pessoa bloqueada', 'pessoas bloqueadas')} na simulação que ainda podem virar cliente`}
				contagem={dados.contagem}
				abaAtiva={aba}
				busca={busca.texto}
				leads={linhas}
				aoTrocarAba={nova => trocar({ estado: nova === 'TODOS' ? null : nova })}
				aoBuscar={busca.aoMudar}
				aoLiberar={setLiberando}
				aoRegistrarContato={registrarContato}
				registrandoContato={contato.ocupada}
				aoTentarDeNovo={tentarDeNovo}
				tentandoDeNovo={novaTentativa.ocupada}
				liberacao={
					escolhido && {
						lead: `${escolhido.cliente} · CPF ${escolhido.cpf}`,
						explicacao:
							'O lead foi bloqueado na simulação. Liberar permite que ele siga o cadastro no app. A ação não precisa de aprovação, mas fica registrada na auditoria com o seu nome.',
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
			<ErroFlutuante texto={contato.erro ?? novaTentativa.erro ?? aindaPendente} />
		</EsmaeceAoRecarregar>
	)
}
