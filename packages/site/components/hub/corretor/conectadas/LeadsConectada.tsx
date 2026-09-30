'use client'

import { PhoneCall } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { casaComABusca } from '@/lib/hub/buscaNaCarteira'
import { rotuloDaOrigem } from '@/lib/hub/cadastroDeLead'
import { liberacaoComLinhaVelha, mensagemDaLiberacao, mensagemDoContato } from '@/lib/hub/errosDoLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { dataHora, duracaoDesde } from '@/lib/hub/formatar'
import { useAcao } from '@/lib/hub/useAcao'
import { useBuscaNaUrl, useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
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

/**
 * Confirmar a B03. Liberou: relê a fila e só então fecha (fechado antes, o lead liberado ficava na lista
 * por um instante). Recusa de linha velha (`NADA_A_LIBERAR` e as outras de `liberacaoComLinhaVelha`):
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

/** B02 e B03 ligadas à API. O status (aba e seletor) e a busca moram na URL (task 20). */
export function LeadsDoCorretorConectada({ iniciais, nome }: { iniciais: string; nome: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const aba: AbaDeLeads = lerFiltro(consulta, 'estado', ESTADOS) ?? 'TODOS'
	const busca = useBuscaNaUrl(consulta, trocar)
	const [liberando, setLiberando] = useState<string | null>(null)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	/** A recusa que fechou a B03 (`confirmarLiberacao`), sobre a lista relida até a próxima ação. */
	const [erroDaLiberacao, setErroDaLiberacao] = useState<string | undefined>()
	/** Registrar o contato avança o lead: um clique, um registro, com o anel no link. */
	const contato = useAcao(mensagemDoContato)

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
				// Sem o Serasa no fluxo (task 58), a API não tem motivo a dar: travessão.
				motivo: l.motivoDoBloqueio ?? '—',
				espera: duracaoDesde(l.esperandoDesdeEm, agora),
				estado: l.estado,
				podeLiberar: l.podeLiberar,
				contato: rotuloDoContato(l.estado, l.proximoContato),
				origem: rotuloDaOrigem(l.origem),
				// o lead em atendimento sem jornada não tem outra ação na linha (re-review da #183)
				href: l.clienteId ? `/dwhub/clientes/${l.clienteId}` : null,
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
			await confirmarLiberacao({
				liberar: () => chamarApi(`/leads/${escolhido.id}/liberacao`, { metodo: 'POST', corpo: { motivo } }),
				reler: leitura.recarregar,
				fechar,
				errarNoDialogo: setErro,
				errarNaTela: setErroDaLiberacao,
			})
		} finally {
			setEnviando(false)
		}
	}

	const abrirLiberacao = (id: string) => {
		// O erro de um "Registrar" anterior esconderia o da liberação (os dois dividem o ErroFlutuante).
		contato.limparErro()
		setErroDaLiberacao(undefined)
		setLiberando(id)
	}

	const registrarContato = async (id: string) => {
		const lead = dados.leads.find(l => l.id === id)
		const proximo = lead?.proximoContato
		if (!proximo) return
		setErroDaLiberacao(undefined)
		await contato.executar(id, async () => {
			await chamarApi(`/leads/${id}/contato`, { metodo: 'PATCH', corpo: { estado: proximo } })
			await leitura.recarregar()
		})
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
				aoLiberar={abrirLiberacao}
				aoRegistrarContato={registrarContato}
				registrandoContato={contato.ocupada}
				liberacao={
					escolhido && {
						lead: `${escolhido.cliente} · CPF ${escolhido.cpf}`,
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
			<ErroFlutuante texto={contato.erro ?? erroDaLiberacao} />
		</EsmaeceAoRecarregar>
	)
}
