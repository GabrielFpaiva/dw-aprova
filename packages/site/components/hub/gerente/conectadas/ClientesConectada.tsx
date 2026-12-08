'use client'

import { Calculator, Plus, UserPlus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useEffect, useRef } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { creditoNaTela, IDS_DOS_CREDITOS } from '@/lib/hub/creditoNaCarteira'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro, lerId, opcoesDaLeitura } from '@/lib/hub/filtrosNaUrl'
import { tempoDesde } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { lerPagina, type PaginaDaLista } from '@/lib/hub/paginacao'
import type { Perfil } from '@/lib/hub/perfil'
import { useBuscaNaUrl, useFiltrosNaUrl, usePaginaNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { NAVBAR_DO_CORRESPONDENTE } from '../../correspondente/conectadas/navbar'
import { useNovaSimulacao } from '../../correspondente/conectadas/useNovaSimulacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { EtapaCliente } from '../../etapas'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { type AbaClientes, Clientes } from '../Clientes'
import { NAVBAR_DO_GERENTE } from '../navbar'

/** O que `GET /hub/admin/clientes` devolve (CarteiraDeClientesOutputSchema, na API). */
interface CarteiraLida {
	contagem: Record<AbaClientes, number>
	/** Task 42; a API de antes não manda, e a lista não avisa o corte. */
	pagina?: PaginaDaLista
	/** Opcional só enquanto a API de antes do deploy não manda (`opcoesDaLeitura`). */
	corretores?: { id: string; nome: string }[]
	clientes: {
		id: string
		nome: string
		cpf: string
		unidade: string | null
		corretor: string | null
		correspondente: string | null
		processoId: string | null
		atualizadoEm: Date
		etapa: EtapaCliente
		/** Task 72; a API de antes não manda. */
		credito?: string | null
		/** Task 92; a API de antes não manda, e a A03 fica sem a coluna CONTATO. */
		whatsapp?: string | null
	}[]
	/**
	 * O recorte do crédito que a API aplicou (task 72). A API de antes não manda e ignora o parâmetro: sem
	 * ele, a tela não oferece o filtro, que não filtraria.
	 */
	recorte?: { credito: string | null }
}

const ABAS: readonly AbaClientes[] = ['EM_NEGOCIACAO', 'FINANCIAMENTO', 'CONTRATO_ASSINADO', 'SEM_NEGOCIACAO']

/**
 * Para onde a linha leva. O Gerente abre a A04; o correspondente, que não tem a A04, abre o processo
 * dele (C02). Cliente sem processo não leva a lugar nenhum para ele.
 */
export function destinoDoCliente(
	correspondente: boolean,
	cliente: { id: string; processoId: string | null },
): string | undefined {
	if (!correspondente) return `/dwhub/clientes/${cliente.id}`
	return cliente.processoId ? `/dwhub/financiamentos/${cliente.processoId}` : undefined
}

/**
 * A03 ligada à API. O correspondente abre a mesma tela, recortada pela API nos clientes dos
 * processos dele, com a linha levando ao processo (`destinoDoCliente`) e sem "Novo cliente": ele
 * não fala com o cliente.
 */
export function ClientesConectada({ iniciais, papel }: { iniciais: string; papel: Perfil['papel'] }) {
	const correspondente = papel === 'CORRESPONDENTE'
	const novaSimulacao = useNovaSimulacao()
	/**
	 * O Gerente cadastra cliente desde 28/09 (B14 com o menu dele): o cliente entra na fila de leads, sem
	 * corretor, até a atribuição (task 60).
	 */
	const navbarDoPapel = correspondente
		? {
				...NAVBAR_DO_CORRESPONDENTE,
				acao: {
					rotulo: 'Nova simulação',
					icone: Calculator,
					iconeNoCelular: Plus,
					aoClicar: novaSimulacao.abrir,
				},
			}
		: {
				...NAVBAR_DO_GERENTE,
				acao: {
					rotulo: 'Novo cliente',
					icone: UserPlus,
					iconeNoCelular: Plus,
					aoClicar: () => navegar('/dwhub/clientes/novo'),
				},
			}
	/**
	 * Aba, corretor, busca (task 20) e crédito (task 72) moram na URL e vão à API: a lista chega com 50
	 * linhas no máximo.
	 */
	const { consulta, trocar } = useFiltrosNaUrl()
	const aba = lerFiltro(consulta, 'aba', ABAS) ?? 'TODOS'
	const corretorId = lerId(consulta, 'corretor')
	const busca = useBuscaNaUrl(consulta, trocar)
	// task 72: a fila de quem espera a análise de crédito (ou com o crédito não aprovado)
	const credito = lerFiltro(consulta, 'credito', IDS_DOS_CREDITOS)
	// task 42: a página também mora na URL; o hook abaixo, depois da leitura, cuida da volta
	const pagina = lerPagina(consulta)
	const leitura = useLeitura<CarteiraLida>(
		caminhoComFiltros('/hub/admin/clientes', {
			aba: aba === 'TODOS' ? null : aba,
			corretorId,
			busca: busca.aplicada,
			credito,
			pagina: pagina === 1 ? null : String(pagina),
		}),
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)
	// se a barra já apareceu nesta montagem (a falha ou a lista): o `carregando` de depois usa a mesma raiz e não a remonta
	const barraJaApareceu = useRef(false)
	useEffect(() => {
		if (leitura.estado !== 'carregando') barraJaApareceu.current = true
	}, [leitura.estado])
	const lida = leitura.estado === 'pronta' ? leitura.dados : undefined
	const paginas = usePaginaNaUrl(consulta, trocar, lida?.pagina, lida?.clientes.length ?? 0, leitura.relendo)
	const navbar = { ativa: 'clientes' as const, iniciais, ...navbarDoPapel }
	const escopo = correspondente ? 'clientes dos seus processos' : undefined
	if (leitura.estado === 'erro' || (leitura.estado === 'carregando' && barraJaApareceu.current))
		// a leitura falhou, ou corre depois de a barra já ter aparecido (o ✕ do chip na tela de erro, o erro em cache
		// relido): a mesma tela da carteira (`Clientes` com `erro`) sob a mesma raiz, com a barra e os chips à vista para
		// desfazer o filtro (125-A, matriz de estados). Só o miolo troca (a falha ou o carregando, `erro` nulo); a barra
		// não remonta, e o painel aberto e o foco ficam. Sem `recorte` para dizer o que a leitura aplicou, o chip é o que a
		// URL escolheu. Os filhos seguem as posições da carteira: o 2º é o diálogo da nova simulação.
		return (
			<EsmaeceAoRecarregar recarregando={false}>
				<Clientes
					navbar={navbar}
					erro={leitura.estado === 'erro' ? leitura.erro : null}
					escopo={escopo}
					abaAtiva={aba}
					aoTrocarAba={nova => trocar({ aba: nova === 'TODOS' ? null : nova })}
					corretorId={corretorId}
					filtroDeCredito={credito ? { escolhido: credito } : undefined}
					busca={busca.texto}
					aoBuscar={busca.aoMudar}
					aoTrocarFiltros={trocar}
				/>
				<AnimatePresence>{novaSimulacao.dialogo}</AnimatePresence>
			</EsmaeceAoRecarregar>
		)
	if (leitura.estado !== 'pronta') return <EstadoDaTela forma={ESQUELETO_DA_TELA.A03} navbar={navbar} />

	const agora = new Date()
	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Clientes
				paginacao={{ pagina: leitura.dados.pagina, aoIrPara: paginas.aoIrPara }}
				iniciais={iniciais}
				escopo={escopo}
				navbarDoPapel={navbarDoPapel}
				contagem={leitura.dados.contagem}
				abaAtiva={aba}
				aoTrocarAba={nova => trocar({ aba: nova === 'TODOS' ? null : nova })}
				corretores={opcoesDaLeitura(leitura.dados.corretores)}
				corretorId={corretorId}
				busca={busca.texto}
				aoBuscar={busca.aoMudar}
				aoTrocarFiltros={trocar}
				// o `pagina.total` é o do recorte (aba, corretor, crédito e busca); enquanto a lista relê, sem número (D-2)
				total={leitura.recarregando ? undefined : leitura.dados.pagina?.total}
				filtroDeCredito={
					// o crédito da URL só aparece escolhido se a leitura diz que o aplicou (review da #192); com a lista do
					// caminho anterior à vista, é o pedido em voo (o da URL) que vale
					leitura.dados.recorte
						? { escolhido: creditoNaTela(credito, leitura.dados.recorte, leitura.doCaminhoAnterior) }
						: undefined
				}
				clientes={leitura.dados.clientes.map(c => ({
					id: c.id,
					nome: c.nome,
					href: destinoDoCliente(correspondente, c),
					cpf: c.cpf,
					unidade: c.unidade,
					corretor: c.corretor ?? '—',
					correspondente: c.correspondente,
					atualizado: tempoDesde(c.atualizadoEm, agora),
					etapa: c.etapa,
					credito: c.credito ?? null,
					// `undefined` (a API de antes) segue `undefined`: é o que diz à A03 que não há coluna
					whatsapp: c.whatsapp,
				}))}
			/>
			<AnimatePresence>{novaSimulacao.dialogo}</AnimatePresence>
		</EsmaeceAoRecarregar>
	)
}
