import { Check, Copy, Link2, Mail, Send, User, UserPlus, Users } from 'lucide-react'
import { conviteCompleto } from '@/lib/hub/gerente'
import { PAPEL_LEGIVEL } from '@/lib/papeis'
import { Campo } from '../Campo'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'

export interface ValoresDoConvite {
	nome: string
	email: string
	/** Um dos papéis internos; `''` enquanto ninguém escolheu. */
	papel: string
}

/** Os três papéis internos: `CLIENTE` não opera o Hub, e a API recusa convidá-lo. */
const PERFIS = Object.entries(PAPEL_LEGIVEL).map(([valor, rotulo]) => ({ valor, rotulo }))

export interface ConvidarUsuarioProps {
	valores: ValoresDoConvite
	enviando?: boolean
	/** A recusa da API (`mensagemDoErroDoConvite`). */
	erro?: string
	aoMudar?: (campo: keyof ValoresDoConvite, valor: string) => void
	aoCancelar?: () => void
	aoEnviar?: () => void
}

/**
 * D03.3 · Convidar usuário (bMO7v, 62 do mapa), e D03.4 com a recusa da API (bQnOe). Casca
 * comum (`Dialogo`) no lugar do registrar pedido do titular. A conta nasce quando a pessoa
 * aceita o link do e-mail.
 *
 * Só nome, e-mail e perfil, em qualquer perfil (alterações de 06/10): o CRECI, o WhatsApp e o CPF do
 * corretor ele mesmo informa, ao aceitar o convite.
 */
export function ConvidarUsuario(props: ConvidarUsuarioProps) {
	const v = props.valores
	return (
		<Dialogo
			topo={107}
			icone={UserPlus}
			tom="navy"
			titulo="Convidar usuário"
			subtitulo="A pessoa recebe um link por e-mail para criar a senha · vale por 3 dias"
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.enviando}
			primario={{
				carregando: props.enviando,
				rotulo: props.enviando ? 'Enviando…' : 'Enviar convite',
				icone: Send,
				desabilitado: !conviteCompleto(v) || props.enviando,
				aoClicar: props.aoEnviar,
			}}
		>
			<Campo
				rotulo="Nome"
				icone={User}
				autoComplete="off"
				maxLength={120}
				value={v.nome}
				onChange={e => props.aoMudar?.('nome', e.target.value)}
			/>
			<Campo
				rotulo="E-mail"
				icone={Mail}
				type="email"
				autoComplete="off"
				maxLength={160}
				value={v.email}
				onChange={e => props.aoMudar?.('email', e.target.value)}
			/>
			<CampoDeEscolha
				rotulo="Perfil"
				icone={Users}
				vazio="Escolha o perfil"
				opcoes={PERFIS}
				value={v.papel}
				onChange={e => props.aoMudar?.('papel', e.target.value)}
			/>
		</Dialogo>
	)
}

export interface ReenviarConviteProps {
	nome: string
	email: string
	enviando?: boolean
	erro?: string
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * D03.5 · Reenviar convite (NqphL), da linha de quem ainda não aceitou. Pede confirmação porque o reenvio
 * troca o link: o do e-mail anterior para de funcionar.
 */
export function ReenviarConvite(props: ReenviarConviteProps) {
	return (
		<Dialogo
			topo={199}
			icone={Send}
			tom="navy"
			titulo="Reenviar convite"
			subtitulo={`${props.nome} · ${props.email}`}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.enviando}
			primario={{
				carregando: props.enviando,
				rotulo: props.enviando ? 'Reenviando…' : 'Reenviar convite',
				icone: Send,
				desabilitado: props.enviando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				Um e-mail novo vai para {props.email}, com mais 3 dias para aceitar. O link do e-mail anterior deixa
				de valer.
			</p>
		</Dialogo>
	)
}

export interface LinkDoConviteProps {
	nome: string
	email: string
	link: string
	/** `false` quando o provedor recusou: o convite vale, e o link copiado é o caminho. */
	emailEnviado: boolean
	copiado?: boolean
	/** O navegador recusou a área de transferência: a pessoa seleciona o link e copia à mão. */
	erro?: string
	aoCopiar?: () => void
	aoFechar?: () => void
}

/**
 * O link do convite, depois de convidar ou reenviar (08/10). O Gerente copia e manda por outro canal
 * (WhatsApp, por exemplo), e não depende do e-mail chegar. Sem desenho no pen: usa a casca dos diálogos.
 */
export function LinkDoConvite(props: LinkDoConviteProps) {
	return (
		<Dialogo
			topo={199}
			icone={Link2}
			tom={props.emailEnviado ? 'green' : 'warn'}
			titulo="Link do convite"
			subtitulo={`${props.nome} · ${props.email}`}
			erro={props.erro}
			aoCancelar={props.aoFechar}
			rotuloDoCancelar="Fechar"
			primario={{
				rotulo: props.copiado ? 'Link copiado' : 'Copiar link',
				icone: props.copiado ? Check : Copy,
				aoClicar: props.aoCopiar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				{props.emailEnviado
					? `O convite foi enviado para ${props.email}. Se preferir, copie o link e mande por outro canal.`
					: 'O e-mail não saiu. Copie o link e mande para a pessoa por outro canal. Ele vale por 3 dias.'}
			</p>
			<Campo
				rotulo="Link do convite"
				icone={Link2}
				readOnly
				value={props.link}
				onFocus={e => e.currentTarget.select()}
			/>
		</Dialogo>
	)
}
