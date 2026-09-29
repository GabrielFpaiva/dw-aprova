'use client'

import { Plus } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { caminhoDasUnidades } from '@/lib/hub/cadastroDoEstoque'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { dinheiro } from '@/lib/hub/formatar'
import { navegar } from '@/lib/hub/navegacao'
import { pendente } from '@/lib/hub/pendencias'
import { useAcao } from '@/lib/hub/useAcao'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { NAVBAR_DO_CORRETOR } from '../../corretor/conectadas/navbar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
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
 * A10 ligada à API. "Histórico" ainda não tem tela; cai em pendente.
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
	const caminho = `${caminhoDasUnidades(empreendimentoId)}${aba === 'TODAS' ? '' : `?estado=${aba}`}`
	const leitura = useLeitura<UnidadesLidas>(caminho, { manterAoTrocar: true })
	/** Publicar, bloquear e desbloquear: uma por vez, com o anel no controle e o erro visível. */
	const andamento = useAcao()
	const navbar = consulta
		? { ativa: 'imoveis' as const, iniciais, ...NAVBAR_DO_CORRETOR }
		: { ativa: 'imoveis' as const, iniciais, acao: { rotulo: 'Nova unidade', icone: Plus } }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A10}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { empreendimento, contagem, unidades } = leitura.dados
	const dados = [
		`${contagem.TODAS} unidades`,
		`${contagem.DISPONIVEL} disponíveis`,
		`${contagem.EM_NEGOCIACAO} em negociação`,
		`${contagem.RESERVADA} reservadas`,
		`${contagem.VENDIDA} vendidas`,
		`${contagem.BLOQUEADA} ${contagem.BLOQUEADA === 1 ? 'bloqueada' : 'bloqueadas'}`,
	].join(' · ')

	/** Publicar e ocultar são a mesma rota: o `PATCH` leva o estado que se quer. */
	async function alternarPublicacao() {
		await andamento.executar('publicacao', async () => {
			await chamarApi(`/empreendimentos/${empreendimentoId}/publicacao`, {
				metodo: 'PATCH',
				corpo: { publicado: !empreendimento.publicado },
			})
			await leitura.recarregar()
		})
	}

	async function agir(id: string, acao: 'BLOQUEAR' | 'LIBERAR' | 'HISTORICO') {
		if (acao === 'HISTORICO') return pendente('historico-da-unidade')()
		if (andamento.ocupada) return
		if (acao === 'BLOQUEAR') {
			// O motivo é opcional na API; o pen não desenha onde escrevê-lo (mesma lacuna da recusa).
			// Cancelar o prompt (null) desiste; antes, bloqueava do mesmo jeito, só que sem motivo.
			const digitado = window.prompt('Motivo do bloqueio (opcional)')
			if (digitado === null) return
			const motivo = digitado.trim()
			await andamento.executar(`${id}:BLOQUEAR`, async () => {
				await chamarApi(`/unidades/${id}/bloqueio`, { metodo: 'PATCH', corpo: motivo ? { motivo } : {} })
				await leitura.recarregar()
			})
			return
		}
		await andamento.executar(`${id}:LIBERAR`, async () => {
			await chamarApi(`/unidades/${id}/liberacao`, { metodo: 'PATCH', corpo: {} })
			await leitura.recarregar()
		})
	}

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Unidades
				iniciais={iniciais}
				ocupada={andamento.ocupada}
				consulta={consulta}
				empreendimento={{ nome: empreendimento.nome, dados, publicado: empreendimento.publicado }}
				contagem={contagem}
				abaAtiva={aba}
				aoTrocarAba={setAba}
				aoAgir={agir}
				aoAlternarPublicacao={alternarPublicacao}
				aoEditar={() => navegar(`/dwhub/imoveis/${empreendimentoId}/editar`)}
				aoNovaUnidade={() => navegar(`/dwhub/imoveis/${empreendimentoId}/unidades/nova`)}
				// a edição da unidade é só do Dono: para o corretor, o nome fica texto
				aoEditarUnidade={
					consulta ? undefined : id => navegar(`/dwhub/imoveis/${empreendimentoId}/unidades/${id}/editar`)
				}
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
			<ErroFlutuante texto={andamento.erro} />
		</EsmaeceAoRecarregar>
	)
}
