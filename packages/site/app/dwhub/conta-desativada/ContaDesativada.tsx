import { LogOut, RotateCw, UserRound, UserX } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Botao } from '../../../components/hub/Botao'
import '../../../components/hub/catalogo.css'
import { comDestino } from '../../../lib/auth/destino'
import type { PerfilSemCache } from '../../../lib/hub/api'
import { AuthLayout } from '../components/AuthLayout'
import '../sem-permissao/sem-permissao.css'
import './conta-desativada.css'

/** O que a tela mostra: a primeira leitura em curso, a conta desativada, ou a leitura que falhou. */
export type SituacaoDoAviso = 'carregando' | 'desativada' | 'falha'

/** A ação da tela que está em voo: as duas passam pela mesma trava (§3, "Duas ações da mesma tela em voo"). */
export type AcaoDoAviso = 'sair' | 'tentar'

export type RumoDoAviso = { ir: string } | { mostrar: 'desativada' | 'falha'; email: string | null }

const LOGIN = '/dwhub/login'

/** A lateral do pen (uhLJl): só a conta confirmada desativada a mostra. */
const LATERAL_DESATIVADA = {
	titulo: 'Quem libera o acesso é o Gerente da equipe.',
	subtitulo: 'Com a conta desativada, nenhuma tela do Hub abre.',
}

/** Sem a resposta da API (`carregando`, `falha`) a tela não afirma a desativação: a lateral é a do login. */
const LATERAL_SEM_SABER = {
	titulo: 'O painel de quem toca a venda do começo ao fim.',
	subtitulo: 'Leads, clientes, negociações, financiamento e estoque no mesmo lugar.',
}

/**
 * O que fazer com a leitura de `/equipe/me` do aviso (C-C12): reativada vai à tela de onde a pessoa veio
 * (`destino`, já validado: só caminho do Hub), sem sessão vai ao login levando o destino, e a falha fica na
 * tela com "Tentar de novo", sem afirmar a conta desativada (não prende ninguém numa leitura que falhou uma vez).
 */
export function rumoDoAviso(lido: PerfilSemCache<unknown>, destino: string): RumoDoAviso {
	if (lido.tipo === 'perfil') return { ir: destino }
	if (lido.tipo === 'sem-sessao') return { ir: comDestino(LOGIN, destino) }
	return { mostrar: lido.tipo === 'conta-desativada' ? 'desativada' : 'falha', email: lido.email }
}

/**
 * Lê e decide (D-14). Confirmada a conta desativada pela própria leitura, a sessão **local** acaba aqui: sem
 * isso ela seguia viva no navegador e, numa reativação dias depois, quem abrisse o Hub naquele computador
 * entrava como a pessoa sem senha nem segundo fator. O e-mail já veio da sessão, antes de ela acabar, e o
 * aviso o mostra. Nos outros casos a sessão fica: a falha não prova nada sobre a conta.
 */
export async function abrirAviso(
	destino: string,
	{
		ler,
		encerrarSessaoLocal,
	}: { ler: () => Promise<PerfilSemCache<unknown>>; encerrarSessaoLocal: () => Promise<unknown> },
): Promise<RumoDoAviso> {
	// `lerPerfilSemCache` não rejeita (a falha vem como `tipo: 'falha'`), mas a tela não pode ficar no "Carregando…"
	const lido = await ler().catch((): PerfilSemCache<unknown> => ({ tipo: 'falha', email: null }))
	const rumo = rumoDoAviso(lido, destino)
	if ('mostrar' in rumo && rumo.mostrar === 'desativada')
		// o SDK limpa o armazenamento local mesmo quando falha; o aviso segue de qualquer jeito
		await encerrarSessaoLocal().catch(() => undefined)
	return rumo
}

/**
 * O "Sair" do aviso, igual em toda situação (de propósito, sem olhar a situação):
 * - vai ao login **com** o destino (D-17): o aviso é tela de entrada (pode montar sobre a sessão aal1 que outra
 *   pessoa deixou no navegador; o guard leva a ele), e o "Sair" de tela de entrada com `?destino=` leva o
 *   destino, que é de quem está no teclado (lista de revisão §4, #279). `comDestino` o valida
 *   (`destinoDepoisDoLogin`), e ele é lido com a sessão de quem entra;
 * - sempre encerra a sessão (`sair()` é idempotente sem ela): o `signOut` local do aviso (D-14) devolve
 *   `{ error }` sem remover a sessão quando a renovação do token falha na rede.
 */
export function saidaDoAviso(
	_situacao: SituacaoDoAviso,
	destino: string,
): { encerrarSessao: true; ir: string } {
	return { encerrarSessao: true, ir: comDestino(LOGIN, destino) }
}

interface ContaDesativadaProps {
	situacao: SituacaoDoAviso
	/** O e-mail da própria sessão (D-13): num computador compartilhado, diz qual conta é. Nunca o do Gerente (D-2). */
	email: string | null
	emVoo: AcaoDoAviso | null
	aoSair: () => void
	aoTentarDeNovo: () => void
	/** Leva o foco ao título ao montar ou ao virar `true` (`focaNoTitulo`). */
	focarTitulo?: boolean
}

/**
 * O "Tentar de novo" que volta com a conta desativada some da tela com o foco nele, que cairia no body; o
 * foco vai ao título do aviso. Nos outros casos o botão em foco continua na página.
 */
export function focaNoTitulo(emVoo: AcaoDoAviso | null, depois: SituacaoDoAviso): boolean {
	return emVoo === 'tentar' && depois === 'desativada'
}

/**
 * Tela 05.1 (Conta desativada, task 106.9), o desenho `uhLJl` a partir da 05 (`GHKRH`): a mesma lateral e
 * as mesmas classes da tela sem permissão, sem navbar de papel. Fica fora de `(protegido)`.
 *
 * "Tentar de novo" não desmonta o corpo nem os botões (§6): o andamento fica no próprio botão, que segue na
 * página com o foco, e o "Sair" fica sem ação enquanto isso, e vice-versa.
 */
export function ContaDesativada({
	situacao,
	email,
	emVoo,
	aoSair,
	aoTentarDeNovo,
	focarTitulo = false,
}: ContaDesativadaProps) {
	const saindo = emVoo === 'sair'
	const titulo = useRef<HTMLHeadingElement>(null)
	useEffect(() => {
		if (focarTitulo) titulo.current?.focus({ preventScroll: true })
	}, [focarTitulo])
	const lateral = situacao === 'desativada' ? LATERAL_DESATIVADA : LATERAL_SEM_SABER
	const botaoSair = (
		<Botao
			// na falha, o primário é tentar de novo e o "Sair" passa a secundário
			variante={situacao === 'falha' ? 'secundario' : 'primario'}
			icone={LogOut}
			aoClicar={aoSair}
			carregando={saindo}
			inerte={emVoo === 'tentar'}
		>
			{saindo ? 'Saindo…' : 'Sair'}
		</Botao>
	)

	return (
		<AuthLayout tituloLateral={lateral.titulo} subtituloLateral={lateral.subtitulo}>
			{situacao === 'carregando' ? (
				<>
					<p className="sp-carregando" role="status">
						Carregando…
					</p>
					{/* Antes de saber o estado da conta, quem quer ir embora não espera a leitura. */}
					<div className="sp-form">
						<div className="sp-botoes cd-botoes">{botaoSair}</div>
					</div>
				</>
			) : (
				<>
					{/* Sem a resposta da API não se sabe se a conta está desativada, e a tela não afirma isso. */}
					<div className="sp-copy">
						{/* tabIndex -1: recebe o foco por script (`focarTitulo`) sem entrar na ordem do Tab */}
						{situacao === 'falha' ? (
							<h1 ref={titulo} tabIndex={-1}>
								Não foi possível conferir a sua conta agora.
							</h1>
						) : (
							<>
								<h1 ref={titulo} tabIndex={-1}>
									Sua conta está desativada
								</h1>
								<p>Fale com o gerente para reativar.</p>
							</>
						)}
					</div>

					<div className="sp-form">
						{email ? (
							<div className="sp-aviso cd-aviso">
								<span className="sp-aviso-icone">
									{/* o "x" afirma a desativação: só com a conta confirmada desativada */}
									{situacao === 'desativada' ? <UserX size={20} /> : <UserRound size={20} />}
								</span>
								<div className="sp-aviso-texto">
									<strong>Você entrou como</strong>
									<p>{email}</p>
								</div>
							</div>
						) : null}

						{/* C · Botão (fsoOG) do catálogo, na largura do formulário e com 52 de altura, como no pen. */}
						<div className="sp-botoes cd-botoes">
							{situacao === 'falha' ? (
								<Botao
									variante="primario"
									icone={RotateCw}
									aoClicar={aoTentarDeNovo}
									carregando={emVoo === 'tentar'}
									inerte={saindo}
								>
									Tentar de novo
								</Botao>
							) : null}
							{botaoSair}
						</div>
					</div>
				</>
			)}
		</AuthLayout>
	)
}
