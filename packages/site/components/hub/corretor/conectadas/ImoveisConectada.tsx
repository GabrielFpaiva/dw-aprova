'use client'

import { Building2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useRef, useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { type CapaNaTela, capaQueFica } from '@/lib/hub/capaEstavel'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { dinheiro } from '@/lib/hub/formatar'
import { navegar, relerLeituras } from '@/lib/hub/navegacao'
import {
	destinoDepoisDoInteresse,
	leiturasDepoisDoInteresse,
	mensagemDeAbrirNegociacao,
} from '@/lib/hub/negociacaoDoCliente'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import type { AbaDeImoveis, EstadoDaUnidade, UnidadeNoEstoque } from '../Imoveis'
import { ImoveisDoCorretor, ImoveisSemEmpreendimento } from '../Imoveis'
import { NAVBAR_DO_CORRETOR } from './navbar'
import { useNegociacaoPeloEstoque } from './useNegociacaoPeloEstoque'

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
 * B10 ligada à API. O corretor lê o estoque, quem mexe nele é o Gerente.
 *
 * Com `clienteId` (vindo do detalhe do cliente ou do fim do cadastro), a tela serve para escolher a
 * unidade: cada unidade disponível oferece "Registrar interesse", que registra pelo cliente da
 * carteira (lacuna 3, fechada em 28/09) e volta ao cliente, onde o interesse aparece (task 17).
 *
 * Com `abrir` (o "Iniciar negociação" da B16), a ação vira "Iniciar negociação": escolhe a unidade e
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
	/**
	 * A unidade sendo registrada ou aberta agora: o link dela gira até a navegação. A ref trava o
	 * segundo clique no mesmo tick, que o estado deixava passar.
	 */
	const [registrando, setRegistrandoEstado] = useState<string | null>(null)
	const emVoo = useRef(false)
	const setRegistrando = (unidadeId: string | null) => {
		emVoo.current = unidadeId !== null
		setRegistrandoEstado(unidadeId)
	}
	const [busca, setBusca] = useState('')
	const capaNaTela = useRef<CapaNaTela | null>(null)
	const [escolhido, setEscolhido] = useState<string | null>(null)
	const iniciarNegociacao = useNegociacaoPeloEstoque()
	/** O erro da última ação, na tela: antes era um `window.alert` (anexo B, item 22). */
	const [erro, setErro] = useState<string | undefined>()

	const estoque = useLeitura<EstoqueLido>('/hub/admin/imoveis')
	/**
	 * Enquanto ninguém escolheu, o primeiro empreendimento com unidade disponível (teste de 28/09: o
	 * primeiro da lista estava esgotado e a escolha da unidade abria vazia); sem nenhum, o primeiro.
	 */
	const empreendimentoId =
		escolhido ??
		(estoque.estado === 'pronta'
			? (estoque.dados.empreendimentos.find(e => e.disponiveis > 0)?.id ??
				estoque.dados.empreendimentos[0]?.id ??
				null)
			: null)
	const unidades = useLeitura<UnidadesLidas>(
		empreendimentoId ? `/hub/admin/imoveis/${empreendimentoId}?estado=${aba}` : null,
		// a mesma lista recortada: a troca mantém a tela e a barra do topo avisa
		{ manterAoTrocar: true },
	)

	const navbar = {
		ativa: 'imoveis' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Iniciar negociação', icone: Building2 },
	}
	// Sem empreendimento, não há unidades a ler: a leitura delas nunca sai do carregando (item 25).
	if (estoque.estado === 'pronta' && estoque.dados.empreendimentos.length === 0)
		return <ImoveisSemEmpreendimento iniciais={iniciais} />
	if (estoque.estado !== 'pronta' || unidades.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.B10}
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
						? 'Iniciar negociação'
						: 'Registrar interesse'
					: null
				: 'Ver detalhes',
		}))

	/**
	 * Trocando de empreendimento ou de aba, a lista anterior fica na tela até a nova chegar
	 * (`manterAoTrocar`). Uma ação nela, nesse intervalo, agiria sobre a unidade que já não é a
	 * escolhida: as ações esperam a releitura acabar (a barra do topo avisa).
	 */
	const listaVelha = unidades.recarregando
	const abrirNegociacao = async (unidadeId: string) => {
		if (!clienteId || emVoo.current || listaVelha) return
		setRegistrando(unidadeId)
		setErro(undefined)
		try {
			const { id } = await chamarApi<{ id: string }>('/negociacoes/direta', {
				metodo: 'POST',
				corpo: { clienteId, unidadeId },
			})
			// negociação nova: o destino não tem leitura em cache para ficar velha
			navegar(`/dwhub/negociacoes/${id}`)
		} catch (falha) {
			setRegistrando(null)
			setErro(mensagemDeAbrirNegociacao(falha))
		}
	}

	const registrarInteresse = async (unidadeId: string) => {
		if (!clienteId || emVoo.current || listaVelha) return
		setRegistrando(unidadeId)
		setErro(undefined)
		try {
			await chamarApi(`/clientes/${clienteId}/interesses`, { metodo: 'POST', corpo: { unidadeId } })
		} catch (falha) {
			// Interesse repetido é a mesma notícia boa: ele já está na fila.
			if (!(falha instanceof ErroDaApi && falha.codigo === 'INTERESSE_JA_REGISTRADO')) {
				setRegistrando(null)
				setErro(
					falha instanceof ErroDaApi && falha.codigo === 'UNIDADE_INDISPONIVEL'
						? 'Essa unidade acabou de sair do estoque. Escolha outra.'
						: 'Não foi possível registrar o interesse agora. Tente de novo.',
				)
				return
			}
		}
		await relerLeituras(leiturasDepoisDoInteresse(clienteId))
		navegar(destinoDepoisDoInteresse(clienteId))
	}

	const { contagem } = unidades.dados
	// A capa é a do empreendimento das unidades na tela, e não a do escolhido: na troca, a lista
	// anterior fica até a nova chegar, e a capa nova sobre ela dizia que eram as unidades dele
	// (anexo B, item 63). E a mesma capa reassinada não baixa de novo.
	const doEmpreendimento = unidades.dados.empreendimento.id
	capaNaTela.current = capaQueFica(
		capaNaTela.current,
		{
			empreendimentoId: doEmpreendimento,
			url: estoque.dados.empreendimentos.find(e => e.id === doEmpreendimento)?.capa ?? null,
		},
		Date.now(),
	)
	return (
		<EsmaeceAoRecarregar recarregando={unidades.recarregando}>
			<ImoveisDoCorretor
				iniciais={iniciais}
				aoIniciarNegociacao={iniciarNegociacao.abrir}
				subtitulo={
					clienteId
						? abrir
							? 'Escolha a unidade para abrir a negociação do cliente'
							: 'Escolha a unidade para registrar o interesse do cliente'
						: `${disponiveis} ${disponiveis === 1 ? 'unidade disponível' : 'unidades disponíveis'} · consulta apenas, o estoque é do Gerente`
				}
				empreendimento={unidades.dados.empreendimento.nome}
				empreendimentos={estoque.dados.empreendimentos.map(e => ({
					id: e.id,
					rotulo: `${e.nome} · ${e.disponiveis} ${e.disponiveis === 1 ? 'disponível' : 'disponíveis'}`,
				}))}
				aoTrocarEmpreendimento={setEscolhido}
				capa={capaNaTela.current.url}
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
				agindo={registrando}
				aoAgir={unidadeId => {
					if (listaVelha) return
					if (clienteId) return abrir ? abrirNegociacao(unidadeId) : registrarInteresse(unidadeId)
					setEscolhido(empreendimentoId)
					navegar(`/dwhub/imoveis/${empreendimentoId}?unidade=${unidadeId}`)
				}}
			/>
			<AnimatePresence>{iniciarNegociacao.dialogo}</AnimatePresence>
			<ErroFlutuante texto={erro} />
		</EsmaeceAoRecarregar>
	)
}
