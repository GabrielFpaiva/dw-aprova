'use client'

import { Plus, UserPlus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { caminhoDaCarteira } from '@/lib/hub/buscaNaCarteira'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { tempoDesde } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { lerPagina, type PaginaDaLista } from '@/lib/hub/paginacao'
import { useBuscaNaUrl, useFiltrosNaUrl, usePaginaNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import type { AbaDeClientes, ClienteDoCorretor, EtapaDoCliente } from '../Clientes'
import { ClientesDoCorretor, ETAPAS_DA_ABA } from '../Clientes'
import { NAVBAR_DO_CORRETOR } from './navbar'

/** O que `GET /hub/corretor/clientes` devolve (CarteiraDoCorretorOutputSchema, na API). */
interface CarteiraLida {
	contagem: Record<AbaDeClientes, number>
	/** Task 42; a API de antes não manda, e a lista não avisa o corte. */
	pagina?: PaginaDaLista
	clientes: {
		id: string
		nome: string
		cpf: string
		unidade: string | null
		correspondente: string | null
		atualizadoEm: Date
		etapa: EtapaDoCliente
		telefone: string | null
		negociacaoId: string | null
		/** Task 72; a API de antes não manda. */
		credito?: string | null
	}[]
}

const ABAS: readonly AbaDeClientes[] = ['EM_NEGOCIACAO', 'AGUARDANDO_DOCUMENTO', 'SEM_NEGOCIACAO']

/**
 * B04 ligada à API. Aba, etapa (o filtro da barra) e busca moram na URL (`?aba=&etapa=&busca=`, task 20) e vão à API: a
 * lista chega com 50 linhas no máximo (item 33).
 */
export function ClientesDoCorretorConectada({ iniciais }: { iniciais: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const aba = lerFiltro(consulta, 'aba', ABAS) ?? 'TODOS'
	const etapa = lerFiltro(consulta, 'etapa', ETAPAS_DA_ABA[aba])
	/** A busca vai à API depois de parar de digitar. */
	const busca = useBuscaNaUrl(consulta, trocar)
	// task 42: a página também mora na URL
	const pagina = lerPagina(consulta)
	const leitura = useLeitura<CarteiraLida>(caminhoDaCarteira(aba, busca.aplicada, etapa, pagina), {
		manterAoTrocar: true,
	})
	// se a barra já apareceu nesta montagem (a falha ou a lista): o `carregando` de depois usa a mesma raiz e não a remonta
	const barraJaApareceu = useRef(false)
	useEffect(() => {
		if (leitura.estado !== 'carregando') barraJaApareceu.current = true
	}, [leitura.estado])
	const lida = leitura.estado === 'pronta' ? leitura.dados : undefined
	const paginas = usePaginaNaUrl(consulta, trocar, lida?.pagina, lida?.clientes.length ?? 0, leitura.relendo)
	const aoNovoCliente = () => navegar('/dwhub/clientes/novo')
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Novo cliente', icone: UserPlus, iconeNoCelular: Plus, aoClicar: aoNovoCliente },
	}
	// a etapa da aba que a troca leva: a de outra aba não cabe na nova e sai junto
	const trocarAba = (nova: AbaDeClientes) =>
		trocar({
			aba: nova === 'TODOS' ? null : nova,
			etapa: etapa && ETAPAS_DA_ABA[nova].includes(etapa) ? etapa : null,
		})
	if (leitura.estado === 'erro' || (leitura.estado === 'carregando' && barraJaApareceu.current))
		// a leitura falhou, ou corre depois de a barra já ter aparecido (o ✕ do chip na tela de erro, o erro em cache
		// relido): a mesma tela da carteira (`ClientesDoCorretor` com `erro`) sob a mesma raiz, com a barra e o chip da
		// etapa à vista para desfazer o filtro (125-A, matriz de estados). Só o miolo troca (a falha ou o carregando,
		// `erro` nulo); a barra não remonta, e o painel aberto e o foco ficam.
		return (
			<EsmaeceAoRecarregar recarregando={false}>
				<ClientesDoCorretor
					navbar={navbar}
					erro={leitura.estado === 'erro' ? leitura.erro : null}
					abaAtiva={aba}
					aoTrocarAba={trocarAba}
					etapa={etapa}
					busca={busca.texto}
					aoBuscar={busca.aoMudar}
					aoTrocarFiltros={trocar}
				/>
			</EsmaeceAoRecarregar>
		)
	if (leitura.estado !== 'pronta') return <EstadoDaTela forma={ESQUELETO_DA_TELA.B04} navbar={navbar} />

	const agora = new Date()
	const clientes: ClienteDoCorretor[] = leitura.dados.clientes.map(c => ({
		id: c.id,
		nome: c.nome,
		href: `/dwhub/clientes/${c.id}`,
		cpf: c.cpf,
		unidade: c.unidade,
		correspondente: c.correspondente,
		atualizado: tempoDesde(c.atualizadoEm, agora),
		etapa: c.etapa,
		negociacaoHref: c.negociacaoId ? `/dwhub/negociacoes/${c.negociacaoId}` : undefined,
		credito: c.credito ?? null,
		telefone: c.telefone,
	}))

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<ClientesDoCorretor
				paginacao={{ pagina: leitura.dados.pagina, aoIrPara: paginas.aoIrPara }}
				iniciais={iniciais}
				contagem={leitura.dados.contagem}
				abaAtiva={aba}
				busca={busca.texto}
				etapa={etapa}
				clientes={clientes}
				aoTrocarAba={trocarAba}
				aoBuscar={busca.aoMudar}
				aoTrocarFiltros={trocar}
				// o `pagina.total` é o do recorte (aba, etapa e busca); enquanto a lista relê, sem número (D-2)
				total={leitura.recarregando ? undefined : leitura.dados.pagina?.total}
				aoNovoCliente={aoNovoCliente}
			/>
		</EsmaeceAoRecarregar>
	)
}
