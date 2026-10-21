import { LogOut, RotateCw, UserX } from 'lucide-react'
import { Botao } from '../../../components/hub/Botao'
import '../../../components/hub/catalogo.css'
import type { PerfilSemCache } from '../../../lib/hub/api'
import { AuthLayout } from '../components/AuthLayout'
import '../sem-permissao/sem-permissao.css'
import './conta-desativada.css'

/** O que a tela mostra: a leitura em curso, a conta desativada, ou a leitura que falhou. */
export type SituacaoDoAviso = 'carregando' | 'desativada' | 'falha'

/**
 * O que fazer com a leitura de `/equipe/me` do aviso (C-C12): reativada vai ao Hub, sem sessão vai ao
 * login, e a falha fica na tela com "Tentar de novo", sem afirmar a conta desativada (não prende ninguém
 * numa leitura que falhou uma vez).
 */
export function rumoDoAviso(
	lido: PerfilSemCache<unknown>,
): { ir: '/dwhub' | '/dwhub/login' } | { mostrar: 'desativada' | 'falha'; email: string | null } {
	if (lido.tipo === 'perfil') return { ir: '/dwhub' }
	if (lido.tipo === 'sem-sessao') return { ir: '/dwhub/login' }
	return { mostrar: lido.tipo === 'conta-desativada' ? 'desativada' : 'falha', email: lido.email }
}

interface ContaDesativadaProps {
	situacao: SituacaoDoAviso
	/** O e-mail da própria sessão (D-13): num computador compartilhado, diz qual conta é. Nunca o do Gerente (D-2). */
	email: string | null
	saindo: boolean
	aoSair: () => void
	aoTentarDeNovo: () => void
}

/**
 * Tela 05.1 (Conta desativada, task 106.9), o desenho `uhLJl` a partir da 05 (`GHKRH`): a mesma lateral e
 * as mesmas classes da tela sem permissão, sem navbar de papel. Fica fora de `(protegido)`.
 */
export function ContaDesativada({ situacao, email, saindo, aoSair, aoTentarDeNovo }: ContaDesativadaProps) {
	return (
		<AuthLayout
			tituloLateral="Quem libera o acesso é o Gerente da equipe."
			subtituloLateral="Com a conta desativada, nenhuma tela do Hub abre."
		>
			{situacao === 'carregando' ? (
				<p className="sp-carregando" role="status">
					Carregando…
				</p>
			) : (
				<>
					{/* Sem a resposta da API não se sabe se a conta está desativada, e a tela não afirma isso. */}
					<div className="sp-copy">
						{situacao === 'falha' ? (
							<h1>Não foi possível conferir a sua conta agora.</h1>
						) : (
							<>
								<h1>Sua conta está desativada</h1>
								<p>Fale com o gerente para reativar.</p>
							</>
						)}
					</div>

					<div className="sp-form">
						{email ? (
							<div className="sp-aviso cd-aviso">
								<span className="sp-aviso-icone">
									<UserX size={20} />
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
								<Botao variante="primario" icone={RotateCw} aoClicar={aoTentarDeNovo}>
									Tentar de novo
								</Botao>
							) : null}
							{/* Na falha, o primário é tentar de novo; o "Sair" passa a secundário. */}
							<Botao
								variante={situacao === 'falha' ? 'secundario' : 'primario'}
								icone={LogOut}
								aoClicar={aoSair}
								carregando={saindo}
							>
								{saindo ? 'Saindo…' : 'Sair'}
							</Botao>
						</div>
					</div>
				</>
			)}
		</AuthLayout>
	)
}
