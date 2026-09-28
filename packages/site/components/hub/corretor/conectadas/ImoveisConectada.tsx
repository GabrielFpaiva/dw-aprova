'use client'

import { Building2 } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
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

/**
 * B10 ligada à API. O corretor lê o estoque, quem mexe nele é o Dono.
 *
 * Com `clienteId` (vindo do detalhe do cliente ou do fim do cadastro), a tela serve para escolher a
 * unidade: cada unidade disponível oferece "Registrar interesse", que registra pelo cliente da
 * carteira e leva à fila de interesses (lacuna 3, fechada em 28/09).
 *
 * Com `abrir` (o "Abrir negociação" da B16), a ação vira "Abrir negociação": escolhe a unidade e
 * abre a negociação num passo (`POST /negociacoes/direta`), e leva à B08.
 */
export function ImoveisConectada({
	iniciais,
	clienteId,
	abrir = false,
}: {
	iniciais: string
	clienteId?: string
	abrir?: boolean
}) {
	const [aba, setAba] = useState<AbaDeImoveis>('DISPONIVEL')
	const [registrando, setRegistrando] = useState(false)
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
			acao: clienteId
				? u.estado === 'DISPONIVEL'
					? abrir
						? 'Abrir negociação'
						: 'Registrar interesse'
					: null
				: 'Ver detalhes',
		}))

	const abrirNegociacao = async (unidadeId: string) => {
		if (!clienteId || registrando) return
		setRegistrando(true)
		try {
			const { id } = await chamarApi<{ id: string }>('/negociacoes/direta', {
				metodo: 'POST',
				corpo: { clienteId, unidadeId },
			})
			window.location.href = `/dwhub/negociacoes/${id}`
		} catch (falha) {
			setRegistrando(false)
			const codigo = falha instanceof ErroDaApi ? falha.codigo : null
			window.alert(
				codigo === 'UNIDADE_INDISPONIVEL' || codigo === 'UNIDADE_JA_EM_NEGOCIACAO'
					? 'Essa unidade acabou de sair do estoque. Escolha outra.'
					: codigo === 'CLIENTE_JA_NEGOCIA'
						? 'Esse cliente já tem uma negociação aberta.'
						: codigo === 'CREDITO_NAO_LIBERADO'
							? 'O crédito desse cliente ainda não foi liberado. Veja a situação dele em Leads.'
							: codigo === 'VISITA_AGENDADA_EM_ABERTO'
								? 'Há uma visita agendada para essa unidade. Conclua ou cancele a visita em Interesses antes de abrir.'
								: 'Não deu para abrir a negociação agora. Tente de novo.',
			)
		}
	}

	const registrarInteresse = async (unidadeId: string) => {
		if (!clienteId || registrando) return
		setRegistrando(true)
		try {
			await chamarApi(`/clientes/${clienteId}/interesses`, { metodo: 'POST', corpo: { unidadeId } })
		} catch (falha) {
			// Interesse repetido é a mesma notícia boa: ele já está na fila.
			if (!(falha instanceof ErroDaApi && falha.codigo === 'INTERESSE_JA_REGISTRADO')) {
				setRegistrando(false)
				window.alert(
					falha instanceof ErroDaApi && falha.codigo === 'UNIDADE_INDISPONIVEL'
						? 'Essa unidade acabou de sair do estoque. Escolha outra.'
						: 'Não deu para registrar o interesse agora. Tente de novo.',
				)
				return
			}
		}
		window.location.href = '/dwhub/interesses'
	}

	const { contagem } = unidades.dados
	/**
	 * O seletor passa ao próximo empreendimento, e do último volta ao primeiro. O `Seletor` ainda não
	 * abre lista (os filtros do Hub são da task 86e3dbq8w); o que não pode é o corretor ficar preso
	 * no primeiro, que era o que acontecia.
	 */
	const lidos = estoque.dados.empreendimentos
	const trocarEmpreendimento =
		lidos.length > 1
			? () => {
					const atual = lidos.findIndex(e => e.id === empreendimentoId)
					setEscolhido(lidos[(atual + 1) % lidos.length]?.id ?? null)
				}
			: undefined
	return (
		<ImoveisDoCorretor
			iniciais={iniciais}
			subtitulo={
				clienteId
					? abrir
						? 'Escolha a unidade para abrir a negociação do cliente'
						: 'Escolha a unidade para registrar o interesse do cliente'
					: `${disponiveis} ${disponiveis === 1 ? 'unidade disponível' : 'unidades disponíveis'} · consulta apenas, o estoque é do Dono`
			}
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
			aoTrocarEmpreendimento={trocarEmpreendimento}
			aoAgir={unidadeId => {
				if (clienteId) return abrir ? abrirNegociacao(unidadeId) : registrarInteresse(unidadeId)
				window.location.href = `/dwhub/imoveis/${empreendimentoId}?unidade=${unidadeId}`
			}}
		/>
	)
}
