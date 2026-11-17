import { KeyRound, Lock } from 'lucide-react'
import { Botao } from '../Botao'
import { Campo } from '../Campo'
import { Painel } from '../Painel'

export type CampoDaSenha = 'atual' | 'nova' | 'confirmacao'

export interface SegurancaProps {
	/** De quem é a senha: o usuário que o gerenciador de senhas guarda com a nova. */
	email?: string
	atual: string
	nova: string
	confirmacao: string
	trocando?: boolean
	/** A recusa do formulário ou do Supabase, já em texto. */
	erro?: string
	/** A última troca deu certo: os campos voltam vazios e o aviso fica. */
	trocada?: boolean
	aoMudar?: (campo: CampoDaSenha, valor: string) => void
	aoTrocar?: () => void
}

/**
 * Meu perfil · Segurança (task 124): a troca de senha, que o Hub faz direto no Supabase Auth (`lib/auth/trocaDeSenha`).
 * Pede a atual: a sessão aberta sozinha não prova quem está no teclado. O MFA está desligado por decisão de produto.
 */
export function Seguranca(props: SegurancaProps) {
	const preenchida = Boolean(props.atual && props.nova && props.confirmacao)
	const campo = (nome: CampoDaSenha) => ({
		type: 'password',
		value: props[nome],
		readOnly: props.trocando,
		onChange: (e: { target: { value: string } }) => props.aoMudar?.(nome, e.target.value),
	})
	return (
		<Painel titulo="Segurança" subtitulo="A senha com que você entra no Hub">
			{/* um formulário, para o gerenciador de senhas ligar a nova à conta; o Enter não envia (o botão é `button`) */}
			<form className="dwhub-painel-formulario" onSubmit={e => e.preventDefault()}>
				{props.email ? (
					// o usuário da senha nova (a regra do convite, #322); `hidden` o tira do Tab e do leitor de tela
					<input type="email" name="email" autoComplete="username" value={props.email} readOnly hidden />
				) : null}
				<Campo rotulo="Senha atual" icone={Lock} autoComplete="current-password" {...campo('atual')} />
				<div className="dwhub-perfil-senhas">
					<Campo
						rotulo="Nova senha"
						icone={KeyRound}
						autoComplete="new-password"
						ajuda="De 12 a 72 caracteres."
						{...campo('nova')}
					/>
					<Campo
						rotulo="Confirme a nova senha"
						icone={KeyRound}
						autoComplete="new-password"
						{...campo('confirmacao')}
					/>
				</div>
				{props.erro ? (
					<p className="dwhub-erro" role="alert">
						{props.erro}
					</p>
				) : props.trocada ? (
					<p className="dwhub-dialogo-explicacao" role="status">
						Senha trocada.
					</p>
				) : null}
				<Botao
					variante="secundario"
					icone={KeyRound}
					// o andamento vai no `carregando`, não no `desabilitado`: o botão desligado perderia o foco
					desabilitado={!preenchida && !props.trocando}
					carregando={props.trocando}
					aoClicar={props.aoTrocar}
				>
					{props.trocando ? 'Trocando…' : 'Trocar senha'}
				</Botao>
			</form>
		</Painel>
	)
}
