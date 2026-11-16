'use client'

import { Building2, Plus } from 'lucide-react'
import { useRef } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { type CapaNaTela, capasQueFicam } from '@/lib/hub/capaEstavel'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { numerosDaA09, recorteDaA09 } from '@/lib/hub/estoqueDoCorretor'
import { lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { dinheiro } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { useAcao } from '@/lib/hub/useAcao'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { Imoveis, type SituacaoEmpreendimento } from '../Imoveis'

/**
 * O que `GET /hub/admin/imoveis` devolve (EstoquePorEmpreendimentoOutputSchema, na API). Task 93: a A09 lê
 * só o empreendimento, o valor do prédio e a publicação; as contagens de unidade que a API ainda manda
 * ficam de fora.
 */
interface EstoqueLido {
	empreendimentos: {
		id: string
		nome: string
		publicado: boolean
		valor?: string | null
		capa: string | null
	}[]
}

const SITUACOES: readonly SituacaoEmpreendimento[] = ['PUBLICADO', 'PRE_LANCAMENTO']

/** A09 ligada à API. */
export function ImoveisConectada({ iniciais }: { iniciais: string }) {
	/**
	 * A situação mora na URL (`?situacao=`, task 20) e recorta só a tabela, na tela (`recorteDaA09`): os
	 * números contam o estoque inteiro, e com o recorte na API eles contavam só o recortado.
	 */
	const { consulta, trocar } = useFiltrosNaUrl()
	const situacao = lerFiltro(consulta, 'situacao', SITUACOES)
	const leitura = useLeitura<EstoqueLido>('/hub/admin/imoveis')
	const andamento = useAcao()
	const capasNaTela = useRef<ReadonlyMap<string, CapaNaTela>>(new Map())
	const navbar = {
		ativa: 'imoveis' as const,
		iniciais,
		acao: { rotulo: 'Novo empreendimento', icone: Building2, iconeNoCelular: Plus },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A09}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { empreendimentos } = leitura.dados
	// A API assina as miniaturas de novo a cada leitura: sem guardar a URL, cada releitura (a volta à
	// tela, o "Publicar") baixava e redesenhava todas, e elas piscavam (anexo B, P2 da frente A8).
	capasNaTela.current = capasQueFicam(
		capasNaTela.current,
		empreendimentos.map(e => ({ empreendimentoId: e.id, url: e.capa })),
		Date.now(),
	)

	/** Publicar e ocultar são a mesma rota: o `PATCH` leva o estado que se quer (era o botão da antiga A10). */
	async function alternarPublicacao(id: string) {
		const atual = empreendimentos.find(e => e.id === id)
		if (!atual) return
		await andamento.executar(id, async () => {
			await chamarApi(`/empreendimentos/${id}/publicacao`, {
				metodo: 'PATCH',
				corpo: { publicado: !atual.publicado },
			})
			await leitura.recarregar()
		})
	}

	return (
		<>
			<Imoveis
				iniciais={iniciais}
				situacao={situacao}
				aoFiltrarSituacao={nova => trocar({ situacao: nova })}
				publicando={andamento.ocupada}
				{...numerosDaA09(empreendimentos)}
				empreendimentos={recorteDaA09(empreendimentos, situacao).map(e => ({
					id: e.id,
					nome: e.nome,
					href: `/dwhub/imoveis/${e.id}/editar`,
					capa: capasNaTela.current.get(e.id)?.url ?? e.capa,
					valor: e.valor ? dinheiro(e.valor) : 'Valor a informar',
					situacao: e.publicado ? 'PUBLICADO' : 'PRE_LANCAMENTO',
				}))}
				aoEditar={id => navegar(`/dwhub/imoveis/${id}/editar`)}
				aoAlternarPublicacao={alternarPublicacao}
				aoNovoEmpreendimento={() => navegar('/dwhub/imoveis/novo')}
			/>
			<ErroFlutuante texto={andamento.erro} />
		</>
	)
}
