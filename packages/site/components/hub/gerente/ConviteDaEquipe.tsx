import { BadgeCheck, IdCard, Mail, MessageCircle, Send, User, UserPlus, Users } from 'lucide-react'
import { mascararCpf } from '@/lib/hub/cadastroDeCliente'
import { errosDoCorretor, mascararWhatsapp } from '@/lib/hub/conviteDeCorretor'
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
	/** Só no convite de corretor (task 64); nos outros perfis ficam de fora do envio. */
	creci: string
	/** Com a máscara da tela; o envio tira. */
	whatsapp: string
	cpf: string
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
 * Com o perfil Corretor, o diálogo pede ainda CRECI, WhatsApp e CPF (task 64, decisão 15 da reunião
 * de 29/09). O pen ainda não desenha os três campos: a D03.3 e a D03.4 medidas ficam com eles a mais
 * até o desenho chegar (task 36).
 */
export function ConvidarUsuario(props: ConvidarUsuarioProps) {
	const v = props.valores
	const erros = errosDoCorretor(v)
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
			{v.papel === 'CORRETOR' ? (
				<>
					{/* Sem `maxLength`: o limite da API conta o CRECI depois de aparar, e quem conta é a validação. */}
					<Campo
						rotulo="CRECI"
						icone={BadgeCheck}
						autoComplete="off"
						placeholder="Ex.: CRECI-PB 12345-F"
						ajuda="O número de inscrição, com a UF."
						erro={erros.creci}
						value={v.creci}
						onChange={e => props.aoMudar?.('creci', e.target.value)}
					/>
					<Campo
						rotulo="WhatsApp"
						icone={MessageCircle}
						type="tel"
						inputMode="numeric"
						autoComplete="off"
						placeholder="(83) 9 9912-4477"
						ajuda="Com DDD."
						value={v.whatsapp}
						onChange={e => props.aoMudar?.('whatsapp', mascararWhatsapp(e.target.value, v.whatsapp))}
					/>
					<Campo
						rotulo="CPF"
						icone={IdCard}
						inputMode="numeric"
						autoComplete="off"
						placeholder="000.000.000-00"
						ajuda="Os 11 dígitos."
						erro={erros.cpf}
						value={v.cpf}
						onChange={e => props.aoMudar?.('cpf', mascararCpf(e.target.value))}
					/>
				</>
			) : null}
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
