'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { rotuloDaOrigem } from '@/lib/hub/cadastroDeLead'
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
		motivoDoBloqueio: null
		esperandoDesdeEm: string | Date
		estado: EstadoNaFilaDoGerente
		vencendoOPrazo: boolean
		/** `OrigemDoLead`, do "Novo lead" do Hub. */
		origem: string | null
	}[]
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

	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A02}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { indicadores, contagem, corretores, leads, prazoDeContatoDias } = leitura.dados
	const detalhes = detalhesDosIndicadores(indicadores)
	const escolhido = corretores.find(c => c.id === filtros.corretor)
	const agora = new Date()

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
				}))}
			/>
		</EsmaeceAoRecarregar>
	)
}
