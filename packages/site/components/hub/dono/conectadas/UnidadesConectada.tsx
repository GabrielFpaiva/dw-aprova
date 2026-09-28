'use client'

import { Plus } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { dinheiro } from '@/lib/hub/formatar'
import { pendente } from '@/lib/hub/pendencias'
import { NAVBAR_DO_CORRETOR } from '../../corretor/conectadas/navbar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type EstadoUnidade, Unidades } from '../Unidades'

/** O que `GET /hub/admin/imoveis/:empreendimentoId` devolve (UnidadesDoEmpreendimentoOutputSchema). */
interface UnidadesLidas {
	empreendimento: { id: string; nome: string; publicado: boolean }
	contagem: Record<'TODAS' | EstadoUnidade, number>
	unidades: {
		id: string
		bloco: string
		numero: string
		andar: number
		quartos: number
		metragem: string
		valor: string
		estado: EstadoUnidade
		acao: 'BLOQUEAR' | 'LIBERAR' | null
	}[]
}

/**
 * A10 ligada à API. "Histórico", "Ocultar do app" e "Editar" ainda não têm tela; caem em pendente.
 *
 * Com `consulta`, é o corretor vindo do "Ver detalhes" da B10: a mesma leitura, sem nada que escreva.
 */
export function UnidadesConectada({
	empreendimentoId,
	iniciais,
	consulta = false,
}: {
	empreendimentoId: string
	iniciais: string
	consulta?: boolean
}) {
	const [aba, setAba] = useState<'TODAS' | EstadoUnidade>('TODAS')
	const caminho = `/hub/admin/imoveis/${empreendimentoId}${aba === 'TODAS' ? '' : `?estado=${aba}`}`
	const leitura = useLeitura<UnidadesLidas>(caminho)
	const navbar = consulta
		? { ativa: 'imoveis' as const, iniciais, ...NAVBAR_DO_CORRETOR }
		: { ativa: 'imoveis' as const, iniciais, acao: { rotulo: 'Nova unidade', icone: Plus } }
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { empreendimento, contagem, unidades } = leitura.dados
	const dados = [
		`${contagem.TODAS} unidades`,
		`${contagem.DISPONIVEL} disponíveis`,
		`${contagem.EM_NEGOCIACAO} em negociação`,
		`${contagem.RESERVADA} reservadas`,
		`${contagem.VENDIDA} vendidas`,
		`${contagem.BLOQUEADA} ${contagem.BLOQUEADA === 1 ? 'bloqueada' : 'bloqueadas'}`,
	].join(' · ')

	async function agir(id: string, acao: 'BLOQUEAR' | 'LIBERAR' | 'HISTORICO') {
		if (acao === 'HISTORICO') return pendente('historico-da-unidade')()
		if (acao === 'BLOQUEAR') {
			// O motivo é opcional na API; o pen não desenha onde escrevê-lo (mesma lacuna da recusa).
			const motivo = window.prompt('Motivo do bloqueio (opcional)')?.trim()
			await chamarApi(`/unidades/${id}/bloqueio`, { metodo: 'PATCH', corpo: motivo ? { motivo } : {} })
		} else {
			await chamarApi(`/unidades/${id}/liberacao`, { metodo: 'PATCH', corpo: {} })
		}
		leitura.recarregar()
	}

	return (
		<Unidades
			iniciais={iniciais}
			consulta={consulta}
			empreendimento={{ nome: empreendimento.nome, dados, publicado: empreendimento.publicado }}
			contagem={contagem}
			abaAtiva={aba}
			aoTrocarAba={setAba}
			aoAgir={agir}
			aoOcultarDoApp={pendente('publicar-empreendimento-no-app')}
			aoEditar={pendente('editar-empreendimento')}
			unidades={unidades.map(u => ({
				id: u.id,
				nome: `${u.bloco} · ${u.numero}`,
				andar: `${u.andar}º`,
				quartos: u.quartos,
				metragem: `${Number(u.metragem)} m²`,
				valor: dinheiro(u.valor),
				estado: u.estado,
				acao: u.acao,
			}))}
		/>
	)
}
