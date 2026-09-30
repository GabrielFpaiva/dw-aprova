'use client'

import { Building2 } from 'lucide-react'
import { useRef } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { type CapaNaTela, capasQueFicam } from '@/lib/hub/capaEstavel'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { tempoDesde } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { useAcao } from '@/lib/hub/useAcao'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { Imoveis, type SituacaoEmpreendimento } from '../Imoveis'

/** O que `GET /hub/admin/imoveis` devolve (EstoquePorEmpreendimentoOutputSchema, na API). */
interface EstoqueLido {
	indicadores: {
		unidades: number
		disponiveis: number
		emNegociacao: number
		reservadas: number
		vendidasNoMes: number
		vendidasNoTotal: number
	}
	empreendimentos: {
		id: string
		nome: string
		unidades: number
		disponiveis: number
		emNegociacao: number
		reservadas: number
		vendidas: number
		bloqueadas: number
		publicado: boolean
		capa: string | null
	}[]
	bloqueadas: { id: string; unidade: string; motivo: string | null; desdeEm: Date }[]
}

const SITUACOES: readonly SituacaoEmpreendimento[] = ['PUBLICADO', 'PRE_LANCAMENTO']

/** A09 ligada à API. */
export function ImoveisConectada({ iniciais }: { iniciais: string }) {
	/** A situação mora na URL (`?situacao=`, task 20) e vai à API, que recorta a tabela. */
	const { consulta, trocar } = useFiltrosNaUrl()
	const situacao = lerFiltro(consulta, 'situacao', SITUACOES)
	const leitura = useLeitura<EstoqueLido>(caminhoComFiltros('/hub/admin/imoveis', { situacao }), {
		manterAoTrocar: true,
	})
	const andamento = useAcao()
	const capasNaTela = useRef<ReadonlyMap<string, CapaNaTela>>(new Map())
	const navbar = {
		ativa: 'imoveis' as const,
		iniciais,
		acao: { rotulo: 'Novo empreendimento', icone: Building2 },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A09}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { indicadores: i, empreendimentos, bloqueadas } = leitura.dados
	const agora = new Date()
	const porcentagem = i.unidades ? Math.round((100 * i.disponiveis) / i.unidades) : 0
	// A API assina as miniaturas de novo a cada leitura: sem guardar a URL, cada releitura (a volta à
	// tela, o "Liberar") baixava e redesenhava todas, e elas piscavam (anexo B, P2 da frente A8).
	capasNaTela.current = capasQueFicam(
		capasNaTela.current,
		empreendimentos.map(e => ({ empreendimentoId: e.id, url: e.capa })),
		Date.now(),
	)

	async function liberar(id: string) {
		await andamento.executar(id, async () => {
			await chamarApi(`/unidades/${id}/liberacao`, { metodo: 'PATCH', corpo: {} })
			await leitura.recarregar()
		})
	}

	return (
		<>
			<Imoveis
				iniciais={iniciais}
				situacao={situacao}
				aoFiltrarSituacao={nova => trocar({ situacao: nova })}
				liberando={andamento.ocupada}
				disponiveis={{ valor: i.disponiveis, detalhe: `${porcentagem}% do estoque` }}
				emNegociacao={{
					valor: i.emNegociacao,
					detalhe: `${i.reservadas} ${i.reservadas === 1 ? 'reservada' : 'reservadas'}`,
				}}
				vendidasNoMes={{ valor: i.vendidasNoMes, detalhe: `${i.vendidasNoTotal} no total` }}
				empreendimentos={empreendimentos.map(e => ({
					id: e.id,
					nome: e.nome,
					href: `/dwhub/imoveis/${e.id}`,
					capa: capasNaTela.current.get(e.id)?.url ?? e.capa,
					unidades: e.unidades,
					disponiveis: e.disponiveis,
					emNegociacao: e.emNegociacao,
					reservadas: e.reservadas,
					vendidas: e.vendidas,
					bloqueadas: e.bloqueadas,
					situacao: e.publicado ? 'PUBLICADO' : 'PRE_LANCAMENTO',
				}))}
				bloqueadas={bloqueadas.map(b => ({
					id: b.id,
					unidade: b.unidade,
					motivo: b.motivo ?? 'Sem motivo registrado',
					quando: tempoDesde(b.desdeEm, agora),
				}))}
				aoLiberar={liberar}
				aoNovoEmpreendimento={() => navegar('/dwhub/imoveis/novo')}
			/>
			<ErroFlutuante texto={andamento.erro} />
		</>
	)
}
