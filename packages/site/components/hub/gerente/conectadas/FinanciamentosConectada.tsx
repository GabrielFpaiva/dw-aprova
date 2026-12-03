'use client'

import { Calculator, Plus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { duracaoDesde } from '@/lib/hub/formatar'
import { lerPagina, type PaginaDaLista } from '@/lib/hub/paginacao'
import { useBuscaNaUrl, useFiltrosNaUrl, usePaginaNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { NAVBAR_DO_CORRESPONDENTE } from '../../correspondente/conectadas/navbar'
import { useNovaSimulacao } from '../../correspondente/conectadas/useNovaSimulacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { EtapaBancaria } from '../../etapas'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { type AbaFinanciamentos, Financiamentos } from '../Financiamentos'
import { NAVBAR_DO_GERENTE } from '../navbar'

/** O que `GET /hub/admin/financiamentos` devolve (FilaDeProcessosOutputSchema, na API). */
interface FilaLida {
	indicadores: {
		abertos: number
		diasMediosEmAnalise: number
		emPendencia: number
		pendenciasAbertas: number
		conformesNoMes: number
		contratosNoMes: number
	}
	contagem: Record<AbaFinanciamentos, number>
	/** Task 42; a API de antes não manda, e a lista não avisa o corte. */
	pagina?: PaginaDaLista
	processos: {
		id: string
		cliente: string
		unidade: string
		correspondente: string | null
		protocolo: string | null
		paradoDesdeEm: Date
		etapa: EtapaBancaria
		/** Task 92; a API de antes não manda, e a A07 fica sem a coluna CONTATO. */
		clienteWhatsapp?: string | null
	}[]
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const ETAPAS: readonly AbaFinanciamentos[] = [
	'DOCUMENTOS',
	'SIMULACAO',
	'ASSINATURA',
	'ENVIADO',
	'EM_ANALISE',
	'INCONFORME',
]

/**
 * A07 ligada à API. O correspondente vê os processos dele (o "Ver todos" da C01) e abre cada um na C02; o
 * Gerente vê os da imobiliária inteira, só leitura: sem "Nova simulação" e sem abrir a C02, que é do
 * correspondente (alterações de 01/10).
 */
export function FinanciamentosConectada({
	iniciais,
	doGerente = false,
}: {
	iniciais: string
	doGerente?: boolean
}) {
	const novaSimulacao = useNovaSimulacao()
	const navbarDoPapel = doGerente
		? NAVBAR_DO_GERENTE
		: {
				...NAVBAR_DO_CORRESPONDENTE,
				acao: {
					rotulo: 'Nova simulação',
					icone: Calculator,
					iconeNoCelular: Plus,
					aoClicar: novaSimulacao.abrir,
				},
			}
	/** A aba e a busca moram na URL (`?etapa=&busca=`, task 20) e vão à API: a fila chega com 50 linhas. */
	const { consulta, trocar } = useFiltrosNaUrl()
	const aba = lerFiltro(consulta, 'etapa', ETAPAS) ?? 'TODOS'
	const busca = useBuscaNaUrl(consulta, trocar)
	// task 42: a página também mora na URL
	const pagina = lerPagina(consulta)
	const leitura = useLeitura<FilaLida>(
		caminhoComFiltros('/hub/admin/financiamentos', {
			etapa: aba === 'TODOS' ? null : aba,
			busca: busca.aplicada,
			pagina: pagina === 1 ? null : String(pagina),
		}),
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)
	const lida = leitura.estado === 'pronta' ? leitura.dados : undefined
	const paginas = usePaginaNaUrl(consulta, trocar, lida?.pagina, lida?.processos.length ?? 0, leitura.relendo)
	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		...(doGerente
			? NAVBAR_DO_GERENTE
			: {
					...NAVBAR_DO_CORRESPONDENTE,
					acao: { rotulo: 'Nova simulação', icone: Calculator, iconeNoCelular: Plus },
				}),
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A07}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { indicadores: i, contagem, processos } = leitura.dados
	const agora = new Date()
	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Financiamentos
				paginacao={{ pagina: leitura.dados.pagina, aoIrPara: paginas.aoIrPara }}
				iniciais={iniciais}
				navbarDoPapel={navbarDoPapel}
				ativos={{
					valor: i.abertos,
					detalhe: `Média de ${plural(i.diasMediosEmAnalise, 'dia', 'dias')} em análise`,
				}}
				pendencias={{
					valor: i.emPendencia,
					detalhe: `${plural(i.pendenciasAbertas, 'correção', 'correções')} com o corretor`,
				}}
				aprovadosNoMes={{
					valor: i.conformesNoMes,
					detalhe: `${plural(i.contratosNoMes, 'contrato assinado', 'contratos assinados')}`,
				}}
				contagem={contagem}
				abaAtiva={aba}
				aoTrocarAba={nova => trocar({ etapa: nova === 'TODOS' ? null : nova })}
				busca={busca.texto}
				aoBuscar={busca.aoMudar}
				aoTrocarFiltros={trocar}
				// o `pagina.total` é o do recorte (aba e busca); enquanto a lista relê, sem número (D-2)
				total={leitura.recarregando ? undefined : leitura.dados.pagina?.total}
				processos={processos.map(p => ({
					id: p.id,
					cliente: p.cliente,
					href: doGerente ? undefined : `/dwhub/financiamentos/${p.id}`,
					unidade: p.unidade,
					correspondente: p.correspondente ?? '—',
					protocolo: p.protocolo,
					paradoHa: duracaoDesde(p.paradoDesdeEm, agora),
					etapa: p.etapa,
					whatsapp: p.clienteWhatsapp,
				}))}
			/>
			<AnimatePresence>{novaSimulacao.dialogo}</AnimatePresence>
		</EsmaeceAoRecarregar>
	)
}
