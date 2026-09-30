'use client'

import { UserRoundCheck } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { mascararTelefone } from '@/lib/hub/cadastroDeCliente'
import { rotuloDaOrigem } from '@/lib/hub/cadastroDeLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { mensagemDaAcao } from '@/lib/hub/falhas'
import { duracaoDesde } from '@/lib/hub/formatar'
import {
	caminhoDosLeadsDoGerente,
	detalhesDosIndicadores,
	type EstadoNaFilaDoGerente,
	type FiltrosDosLeads,
	type IndicadoresDosLeads,
	lerFiltrosDosLeads,
	rotaDosLeads,
	subtituloDaFila,
	textoDoCampoDeBusca,
	vazioDaFila,
} from '@/lib/hub/leadsDoGerente'
import {
	caminhoDaDelegacao,
	linhaVelha,
	mensagemDoErroDaTriagem,
	rotuloDaTriagem,
	tomDaTriagem,
} from '@/lib/hub/triagem'
import { useAcao } from '@/lib/hub/useAcao'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { DialogoDeEscolha } from '../../DialogoDeEscolha'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { useDialogoDeTriagem } from '../../useDialogoDeTriagem'
import { LeadsParaRecuperar } from '../Leads'
import { NAVBAR_DO_GERENTE } from '../navbar'

/** O que `GET /hub/gerente/leads` devolve (LeadsDoGerenteOutputSchema, na API). */
interface LeadsLidos {
	indicadores: IndicadoresDosLeads
	prazoDeContatoDias: number
	contagem: Record<'TODOS' | EstadoNaFilaDoGerente, number>
	corretores: { id: string; nome: string }[]
	/** Para quem delegar a triagem (task 62). Ausente na API de antes da 0054. */
	correspondentes?: { id: string; nome: string }[]
	leads: {
		id: string
		/** Nulo no lead da página de captura (task 60), que chega antes do CPF. */
		clienteId: string | null
		cliente: string
		cpf: string | null
		corretor: string | null
		motivoDoBloqueio: null
		esperandoDesdeEm: string | Date
		estado: EstadoNaFilaDoGerente
		vencendoOPrazo: boolean
		/** `OrigemDoLead`, do "Novo lead" do Hub. */
		origem: string | null
		/**
		 * Task 62. Ausentes na API de antes da 0054 (a Vercel sobe antes do Render): sem eles, a coluna
		 * não oferece ação nenhuma, que a API de antes responderia com 404.
		 */
		telefone?: string | null
		triagem?: string | null
		triagemDescricao?: string | null
		triagemDelegadaA?: { id: string; nome: string } | null
	}[]
}

/** A busca vai à URL (e à API) quando a digitação para, não a cada tecla. */
const ESPERA_DA_BUSCA_MS = 300

/**
 * A02 do Gerente ligada à API (task 53). Aba, corretor e busca moram na URL; a troca mantém a tela e
 * a barra do topo avisa (`manterAoTrocar`), como nas outras listas.
 */
export function LeadsDoGerenteConectada({ iniciais }: { iniciais: string }) {
	const router = useRouter()
	const filtros = lerFiltrosDosLeads(useSearchParams())
	const [texto, setTexto] = useState(filtros.busca)
	const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
	useEffect(() => () => clearTimeout(espera.current), [])

	/**
	 * Os filtros da URL de agora, e não os do render em que a busca foi agendada: a aba trocada nos
	 * 300 ms da espera sumia quando a busca chegava à URL (review da task 53).
	 */
	const atuais = useRef(filtros)
	atuais.current = filtros

	const trocar = (mudanca: Partial<FiltrosDosLeads>) =>
		// sem rolar para o topo: quem troca a aba está olhando a lista
		router.replace(rotaDosLeads({ ...atuais.current, ...mudanca }), { scroll: false })

	const buscar = (novo: string) => {
		setTexto(novo)
		clearTimeout(espera.current)
		espera.current = setTimeout(() => {
			espera.current = undefined
			trocar({ busca: novo })
		}, ESPERA_DA_BUSCA_MS)
	}

	// O "voltar" do navegador troca a busca da URL: o campo acompanha, se ninguém está digitando.
	useEffect(() => {
		if (espera.current === undefined) setTexto(atual => textoDoCampoDeBusca(atual, filtros.busca))
	}, [filtros.busca])

	const leitura = useLeitura<LeadsLidos>(caminhoDosLeadsDoGerente(filtros), { manterAoTrocar: true })
	const navbar = { ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais }

	// Task 62: triar, delegar e retomar.
	const triar = useDialogoDeTriagem(leitura.recarregar)
	const [delegando, setDelegando] = useState<{ id: string; nome: string } | null>(null)
	const [correspondente, setCorrespondente] = useState('')
	const [erroDaDelegacao, setErroDaDelegacao] = useState<string | undefined>()
	const delegar = useAcao(mensagemDoErroDaTriagem)
	const retomar = useAcao(mensagemDoErroDaTriagem)
	const [erroNaTela, setErroNaTela] = useState<string | undefined>()

	const fecharDelegacao = () => {
		setDelegando(null)
		setCorrespondente('')
		setErroDaDelegacao(undefined)
	}

	const confirmarDelegacao = async () => {
		if (!delegando || !correspondente) return
		setErroDaDelegacao(undefined)
		let recusa: unknown
		const ok = await delegar.executar('delegar', async () => {
			try {
				await chamarApi(caminhoDaDelegacao(delegando.id), {
					metodo: 'PUT',
					corpo: { correspondenteId: correspondente },
				})
			} catch (e) {
				recusa = e
				throw e
			}
			await leitura.recarregar()
		})
		if (ok) fecharDelegacao()
		else if (recusa !== undefined && linhaVelha(recusa)) {
			// a linha velha (o lead saiu da fila, review da #187): fecha, relê e diz sobre a lista
			fecharDelegacao()
			await leitura.recarregar()
			setErroNaTela(mensagemDoErroDaTriagem(recusa))
		} else if (recusa !== undefined) {
			// o correspondente desativado some da lista relida; a escolha volta ao vazio
			await leitura.recarregar()
			setCorrespondente('')
			setErroDaDelegacao(mensagemDaAcao(recusa, mensagemDoErroDaTriagem))
		}
	}

	const retomarTriagem = async (id: string) => {
		setErroNaTela(undefined)
		triar.limparErroNaTela()
		let recusa: unknown
		await retomar.executar(id, async () => {
			try {
				await chamarApi(caminhoDaDelegacao(id), { metodo: 'DELETE' })
			} catch (e) {
				recusa = e
				throw e
			}
			await leitura.recarregar()
		})
		// a linha velha (o correspondente já triou): relê para a coluna mostrar o que houve
		if (recusa !== undefined && linhaVelha(recusa)) await leitura.recarregar()
	}

	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A02}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { indicadores, contagem, corretores, leads, prazoDeContatoDias, correspondentes } = leitura.dados
	/** A API de antes da 0054 não traz a triagem: sem ela, a coluna não oferece as ações. */
	const temTriagem = correspondentes !== undefined
	const porId = (id: string) => leads.find(l => l.id === id)
	/**
	 * A lista velha à vista enquanto a do recorte novo lê (`manterAoTrocar`): as ações dela esperam. A
	 * releitura de depois de uma ação não conta: ela acontece com a ação em andamento, que já trava as outras.
	 */
	const trocando = leitura.recarregando && !retomar.ocupada && !delegar.ocupada
	const detalhes = detalhesDosIndicadores(indicadores)
	const escolhido = corretores.find(c => c.id === filtros.corretor)
	const agora = new Date()

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<LeadsParaRecuperar
				iniciais={iniciais}
				naFila={{ valor: indicadores.naFila, detalhe: detalhes.naFila }}
				contatoPendente={{ valor: indicadores.contatoPendente, detalhe: detalhes.contatoPendente }}
				recuperadosNoMes={{ valor: indicadores.recuperadosNoMes, detalhe: detalhes.recuperadosNoMes }}
				contagem={contagem}
				abaAtiva={filtros.estado ?? 'TODOS'}
				aoTrocarAba={aba => trocar({ estado: aba === 'TODOS' ? null : aba })}
				corretores={[
					{ id: '', rotulo: 'Todos os corretores' },
					...corretores.map(c => ({ id: c.id, rotulo: c.nome })),
				]}
				corretorEscolhido={
					filtros.corretor ? (escolhido?.nome ?? 'Corretor escolhido') : 'Todos os corretores'
				}
				aoFiltrarCorretor={id => trocar({ corretor: id || null })}
				busca={texto}
				aoBuscar={buscar}
				subtituloDaFila={subtituloDaFila(prazoDeContatoDias)}
				vazio={vazioDaFila(filtros)}
				leads={leads.map(l => ({
					id: l.id,
					nome: l.cliente,
					href: l.clienteId ? `/dwhub/clientes/${l.clienteId}` : null,
					cpf: l.cpf ?? '—',
					corretor: l.corretor ?? '—',
					espera: duracaoDesde(new Date(l.esperandoDesdeEm), agora),
					estado: l.estado,
					vencendoOPrazo: l.vencendoOPrazo,
					origem: rotuloDaOrigem(l.origem),
					whatsapp: l.telefone ?? null,
					triagem: l.triagem
						? {
								rotulo: rotuloDaTriagem(l.triagem) as string,
								tom: tomDaTriagem(l.triagem),
								descricao: l.triagemDescricao ?? null,
							}
						: null,
					delegadaA: l.triagemDelegadaA?.nome ?? null,
				}))}
				triagem={
					temTriagem
						? {
								aoTriar: id => {
									const lead = porId(id)
									if (!lead || trocando) return
									setErroNaTela(undefined)
									const contato = lead.cpf
										? `CPF ${lead.cpf}`
										: lead.telefone
											? `WhatsApp ${mascararTelefone(lead.telefone)}`
											: null
									triar.abrir(id, contato ? `${lead.cliente} · ${contato}` : lead.cliente)
								},
								aoDelegar: id => {
									const lead = porId(id)
									if (!lead || trocando) return
									setErroNaTela(undefined)
									setDelegando({ id, nome: lead.cliente })
								},
								aoRetomar: id => {
									if (!trocando) void retomarTriagem(id)
								},
								retomando: retomar.ocupada,
							}
						: undefined
				}
			/>
			{triar.dialogo}
			{delegando ? (
				<DialogoDeEscolha
					icone={UserRoundCheck}
					titulo="Delegar a triagem"
					subtitulo={`${delegando.nome} · o correspondente tria e a linha volta com o resultado`}
					campo={{ rotulo: 'Correspondente', icone: UserRoundCheck, vazio: 'Escolha o correspondente' }}
					opcoes={(correspondentes ?? []).map(c => ({ valor: c.id, rotulo: c.nome }))}
					escolhido={correspondente}
					semOpcoes="Nenhum correspondente ativo. Convide ou reative um na Equipe para delegar."
					erro={erroDaDelegacao ?? delegar.erro}
					primario={{ rotulo: 'Delegar', icone: UserRoundCheck }}
					indo={delegar.ocupada === 'delegar'}
					aoEscolher={setCorrespondente}
					aoCancelar={fecharDelegacao}
					aoConfirmar={confirmarDelegacao}
				/>
			) : null}
			<ErroFlutuante texto={triar.erroNaTela ?? retomar.erro ?? erroNaTela} />
		</EsmaeceAoRecarregar>
	)
}
