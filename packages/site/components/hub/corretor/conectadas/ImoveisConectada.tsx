'use client'

import { Building2 } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { dinheiro } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { AbaDeImoveis, EstadoDaUnidade, UnidadeNoEstoque } from '../Imoveis'
import { ImoveisDoCorretor } from '../Imoveis'
import { NAVBAR_DO_CORRETOR } from './navbar'

/** O que `GET /hub/admin/imoveis` devolve (EstoquePorEmpreendimentoOutputSchema, na API). */
interface EstoqueLido {
	empreendimentos: { id: string; nome: string; disponiveis: number; capa: string | null }[]
}

/** O que `GET /hub/admin/imoveis/:empreendimentoId` devolve (UnidadesDoEmpreendimentoOutputSchema). */
interface UnidadesLidas {
	empreendimento: { id: string; nome: string }
	contagem: Record<'TODAS' | EstadoDaUnidade, number>
	unidades: {
		id: string
		bloco: string
		numero: string
		andar: number
		quartos: number
		metragem: string
		valor: string
		estado: EstadoDaUnidade
	}[]
}

/** B10 ligada à API. Só consulta: o corretor lê o estoque, quem mexe nele é o administrador. */
export function ImoveisConectada({ iniciais }: { iniciais: string }) {
	const [aba, setAba] = useState<AbaDeImoveis>('DISPONIVEL')
	const [busca, setBusca] = useState('')
	const [escolhido, setEscolhido] = useState<string | null>(null)

	const estoque = useLeitura<EstoqueLido>('/hub/admin/imoveis')
	/** O primeiro empreendimento enquanto ninguém escolheu: a tela precisa de um para listar. */
	const empreendimentoId =
		escolhido ?? (estoque.estado === 'pronta' ? (estoque.dados.empreendimentos[0]?.id ?? null) : null)
	const unidades = useLeitura<UnidadesLidas>(
		empreendimentoId ? `/hub/admin/imoveis/${empreendimentoId}?estado=${aba}` : '',
	)

	const navbar = {
		ativa: 'imoveis' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Iniciar negociação', icone: Building2 },
	}
	if (estoque.estado !== 'pronta' || unidades.estado !== 'pronta')
		return (
			<EstadoDaTela
				navbar={navbar}
				erro={
					estoque.estado === 'erro' ? estoque.erro : unidades.estado === 'erro' ? unidades.erro : undefined
				}
			/>
		)

	const disponiveis = estoque.dados.empreendimentos.reduce((total, e) => total + e.disponiveis, 0)
	const procurado = busca.trim().toLowerCase()
	const lista: UnidadeNoEstoque[] = unidades.dados.unidades
		.filter(u => !procurado || `${u.bloco} ${u.numero}`.toLowerCase().includes(procurado))
		.map(u => ({
			id: u.id,
			unidade: `${u.bloco} · ${u.numero}`,
			detalhe: `${u.andar}º andar · ${u.quartos} ${u.quartos === 1 ? 'quarto' : 'quartos'} · ${Number(u.metragem)} m²`,
			valor: dinheiro(u.valor),
			estado: u.estado,
			/**
			 * "Registrar interesse" some: registrar interesse só existe na porta do app, com o token
			 * do cliente — lacuna 3 da spec. Fica "Ver detalhes", que é consulta e existe.
			 */
			acao: 'Ver detalhes',
		}))

	const { contagem } = unidades.dados
	return (
		<ImoveisDoCorretor
			iniciais={iniciais}
			subtitulo={`${disponiveis} ${disponiveis === 1 ? 'unidade disponível' : 'unidades disponíveis'} · consulta apenas, o estoque é do administrador`}
			empreendimento={unidades.dados.empreendimento.nome}
			capa={estoque.dados.empreendimentos.find(e => e.id === empreendimentoId)?.capa ?? null}
			abaAtiva={aba}
			contagem={{
				DISPONIVEL: contagem.DISPONIVEL,
				EM_NEGOCIACAO: contagem.EM_NEGOCIACAO,
				RESERVADA: contagem.RESERVADA,
				VENDIDA: contagem.VENDIDA,
			}}
			busca={busca}
			unidades={lista}
			aoTrocarAba={setAba}
			aoBuscar={setBusca}
			aoAgir={unidadeId => {
				setEscolhido(empreendimentoId)
				window.location.href = `/dwhub/imoveis/${empreendimentoId}?unidade=${unidadeId}`
			}}
		/>
	)
}
