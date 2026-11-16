'use client'

import { Building2, Handshake } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { aAcaoPodeTerAcontecido, chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { type CapaNaTela, capasQueFicam } from '@/lib/hub/capaEstavel'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import {
	empreendimentosNaB10,
	mensagemDoInteressePeloEstoque,
	subtituloDaB10,
} from '@/lib/hub/estoqueDoCorretor'
import { navegar, relerLeituras } from '@/lib/hub/navegacao'
import {
	destinoDepoisDoInteresse,
	leiturasDepoisDoInteresse,
	mensagemDeAbrirNegociacao,
	textoSemReleitura,
} from '@/lib/hub/negociacaoDoCliente'
import { empreendimentoPrimeiro, preparoDaB10 } from '@/lib/hub/novaNegociacao'
import type { PreferenciaDeAndar } from '@/lib/hub/preferenciaDeAndar'
import { useAvisar } from '../../AvisoDoHub'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { ImoveisDoCorretor, ImoveisSemEmpreendimento } from '../Imoveis'
import { NAVBAR_DO_CORRETOR } from './navbar'
import { useNegociacaoPeloEstoque } from './useNegociacaoPeloEstoque'

/**
 * O que `GET /hub/admin/imoveis` devolve (EstoquePorEmpreendimentoOutputSchema, na API). O `valor` é da
 * task 93: a API de antes não manda, e o cartão diz "Valor a informar".
 */
interface EstoqueLido {
	empreendimentos: { id: string; nome: string; valor?: string | null; capa: string | null }[]
}

/**
 * B10 ligada à API. O corretor lê o estoque, quem mexe nele é o Gerente.
 *
 * Com `clienteId` (vindo do detalhe do cliente ou do fim do cadastro), a tela serve para escolher o
 * imóvel: cada empreendimento pede a preferência de andar e oferece "Registrar interesse", que registra
 * pelo cliente da carteira (lacuna 3, fechada em 28/09) e volta ao cliente, onde o interesse aparece
 * (task 17).
 *
 * Com `abrir` (o "Iniciar negociação" da B16), a ação vira "Iniciar negociação": escolhe o empreendimento
 * e o andar e abre a negociação num passo (`POST /negociacoes/direta`), e leva à B08.
 *
 * Task 93 (reunião de 08/10): sem unidade, o pedido leva `empreendimentoId` + `preferenciaAndar`. A API de
 * antes exige `unidadeId` e recusa: esta tela só sobe com a API da task 93 no ar.
 */
export function ImoveisConectada({
	iniciais,
	clienteId,
	abrir = false,
	empreendimentoDaUrl,
	andarDaUrl,
}: {
	iniciais: string
	clienteId?: string
	abrir?: boolean
	/** `?empreendimento=` e `&andar=` do "Iniciar negociação" da B16 (106.4); só valem em modo `abrir`. */
	empreendimentoDaUrl?: string | null
	andarDaUrl?: string | null
}) {
	/**
	 * O empreendimento sendo registrado ou aberto agora: o link dele gira até a navegação. A ref trava o
	 * segundo clique no mesmo tick, que o estado deixava passar.
	 */
	const [registrando, setRegistrandoEstado] = useState<string | null>(null)
	const emVoo = useRef(false)
	const setRegistrando = (empreendimentoId: string | null) => {
		emVoo.current = empreendimentoId !== null
		setRegistrandoEstado(empreendimentoId)
	}
	const [busca, setBusca] = useState('')
	const capasNaTela = useRef<ReadonlyMap<string, CapaNaTela>>(new Map())
	/** A preferência de andar escolhida em cada cartão (task 93). */
	const [preferencias, setPreferencias] = useState<Record<string, PreferenciaDeAndar | undefined>>({})
	const iniciarNegociacao = useNegociacaoPeloEstoque()
	/** O erro da última ação, na tela: antes era um `window.alert` (anexo B, item 22). */
	const [erro, setErro] = useState<string | undefined>()
	const avisar = useAvisar()

	const estoque = useLeitura<EstoqueLido>('/hub/admin/imoveis')
	const vazio = estoque.estado === 'pronta' && estoque.dados.empreendimentos.length === 0
	/**
	 * A recusa do último empreendimento do estoque (review da #332): o estoque relido vem vazio, a tela troca para o
	 * estado vazio e o link que tinha o foco sai com o cartão. O texto da recusa fica na tela, e o foco vai a ele.
	 */
	const erroNoVazio = useRef<HTMLParagraphElement>(null)
	useEffect(() => {
		if (vazio && erro && document.activeElement === document.body)
			erroNoVazio.current?.focus({ preventScroll: true })
	}, [vazio, erro])

	const navbar = {
		ativa: 'imoveis' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: { rotulo: 'Iniciar negociação', icone: Building2, iconeNoCelular: Handshake },
	}
	if (vazio)
		return (
			<>
				<ImoveisSemEmpreendimento iniciais={iniciais} />
				{/* a mesma marcação do `ErroFlutuante`, com a ref que recebe o foco */}
				{erro ? (
					<p ref={erroNoVazio} tabIndex={-1} className="dwhub-erro dwhub-erro-flutuante" role="alert">
						{erro}
					</p>
				) : null}
			</>
		)
	if (estoque.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.B10}
				navbar={navbar}
				erro={estoque.estado === 'erro' ? estoque.erro : undefined}
			/>
		)

	const { empreendimentos } = estoque.dados
	// A API assina as capas de novo a cada leitura: sem guardar a URL, cada releitura redesenhava todas.
	capasNaTela.current = capasQueFicam(
		capasNaTela.current,
		empreendimentos.map(e => ({ empreendimentoId: e.id, url: e.capa })),
		Date.now(),
	)
	// 106.4: com o interesse vivo único, a B10 abre com o cartão dele primeiro e o andar dele escolhido;
	// nada é gravado até o clique. Fora do modo `abrir`, ou com id/andar que não valem, abre como sempre.
	const preparo = clienteId && abrir ? preparoDaB10(empreendimentoDaUrl, andarDaUrl, empreendimentos) : null
	const lista = empreendimentoPrimeiro(
		empreendimentosNaB10(empreendimentos, busca).map(e => ({
			...e,
			capa: capasNaTela.current.get(e.id)?.url ?? e.capa,
		})),
		preparo?.empreendimentoId ?? null,
	)
	// o que a pessoa escolheu no cartão vale mais que o que veio do interesse (inclusive desfazer a escolha)
	const preferenciasNaTela: Record<string, PreferenciaDeAndar | undefined> = {
		...(preparo?.preferencia ? { [preparo.empreendimentoId]: preparo.preferencia } : {}),
		...preferencias,
	}
	/** A preferência do cartão, conferida: a ação não sai sem ela (a tela já desliga o link). */
	const alvo = (empreendimentoId: string) => {
		const preferenciaAndar = preferenciasNaTela[empreendimentoId]
		return preferenciaAndar ? { empreendimentoId, preferenciaAndar } : null
	}

	const abrirNegociacao = async (empreendimentoId: string) => {
		const pedido = alvo(empreendimentoId)
		if (!clienteId || !pedido || emVoo.current) return
		setRegistrando(empreendimentoId)
		setErro(undefined)
		try {
			const { id } = await chamarApi<{ id: string }>('/negociacoes/direta', {
				metodo: 'POST',
				corpo: { clienteId, ...pedido },
			})
			// negociação nova: o destino não tem leitura em cache para ficar velha
			navegar(`/dwhub/negociacoes/${id}`)
		} catch (falha) {
			await depoisDaFalha(falha, mensagemDeAbrirNegociacao(falha), clienteId)
		}
	}

	/**
	 * A ação do cartão que falhou (revisão da 106.4). Toda saída deixa o link solto, ou leva a outra tela, ou deixa
	 * um texto que diz o que fazer:
	 * - a falha depois do commit: a escrita provavelmente aconteceu, e quem mostra o resultado é a B16. A B10 segue o
	 *   caminho do sucesso do "Registrar interesse" (relê a B16 e vai a ela), com o texto que não convida a repetir
	 *   no aviso do layout, que atravessa a troca de tela; a B16 relida mostra o interesse ou a negociação gravada;
	 * - a recusa (404/409): relê o estoque conferindo o resultado, com o link girando. O link volta com o estoque
	 *   relido; sem ele, fica girando e o texto manda atualizar a página;
	 * - a outra falha (5xx, rede): solta o link, como antes.
	 */
	const depoisDaFalha = async (falha: unknown, texto: string, cliente: string) => {
		if (aAcaoPodeTerAcontecido(falha)) {
			await relerLeituras(leiturasDepoisDoInteresse(cliente))
			avisar(texto)
			navegar(destinoDepoisDoInteresse(cliente))
			return
		}
		if (!(falha instanceof ErroDaApi && (falha.status === 404 || falha.status === 409))) {
			setRegistrando(null)
			setErro(texto)
			return
		}
		const relida = await estoque.recarregarComResultado()
		setErro(textoSemReleitura(texto, relida))
		if (relida) setRegistrando(null)
	}

	const registrarInteresse = async (empreendimentoId: string) => {
		const pedido = alvo(empreendimentoId)
		if (!clienteId || !pedido || emVoo.current) return
		setRegistrando(empreendimentoId)
		setErro(undefined)
		try {
			await chamarApi(`/clientes/${clienteId}/interesses`, { metodo: 'POST', corpo: pedido })
		} catch (falha) {
			// Interesse repetido é a mesma notícia boa: ele já está na fila.
			if (!(falha instanceof ErroDaApi && falha.codigo === 'INTERESSE_JA_REGISTRADO')) {
				await depoisDaFalha(falha, mensagemDoInteressePeloEstoque(falha), clienteId)
				return
			}
		}
		await relerLeituras(leiturasDepoisDoInteresse(clienteId))
		navegar(destinoDepoisDoInteresse(clienteId))
	}

	return (
		<EsmaeceAoRecarregar recarregando={estoque.recarregando}>
			<ImoveisDoCorretor
				iniciais={iniciais}
				aoIniciarNegociacao={iniciarNegociacao.abrir}
				subtitulo={subtituloDaB10(empreendimentos.length, clienteId ? (abrir ? 'ABRIR' : 'INTERESSE') : null)}
				empreendimentos={lista}
				busca={busca}
				aoBuscar={setBusca}
				acao={clienteId ? (abrir ? 'Iniciar negociação' : 'Registrar interesse') : null}
				preferencias={preferenciasNaTela}
				aoEscolherPreferencia={(id, preferencia) =>
					setPreferencias(atual => ({ ...atual, [id]: preferencia }))
				}
				agindo={registrando}
				aoAgir={id => (abrir ? abrirNegociacao(id) : registrarInteresse(id))}
			/>
			<AnimatePresence>{iniciarNegociacao.dialogo}</AnimatePresence>
			<ErroFlutuante texto={erro} />
		</EsmaeceAoRecarregar>
	)
}
