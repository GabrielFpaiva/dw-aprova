import { IdCard, Mail, Megaphone, Phone, User, UserPlus } from 'lucide-react'
import {
	type CampoDeTextoDoLead,
	type CampoDoLead,
	OBSERVACAO_MAXIMA,
	ORIGENS_DO_LEAD,
	type ValoresDoLead,
} from '@/lib/hub/cadastroDeLead'
import { AreaDeTexto } from '../AreaDeTexto'
import { Campo } from '../Campo'
import { CampoDeConfirmacao } from '../CampoDeConfirmacao'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'
import { LinkDeAcao } from '../LinkDeAcao'

export interface DialogoDeNovoLeadProps {
	/** Já mascarados (CPF e telefone), como quem liga os monta enquanto se digita. */
	valores: ValoresDoLead
	/** A mensagem de cada campo: a validação da tela ou o CPF repetido que a API recusou. */
	erros: Partial<Record<CampoDoLead, string>>
	/** O CPF é de um cliente da carteira: o diálogo oferece abrir o cliente em vez de repetir o cadastro. */
	aoAbrirExistente?: () => void
	enviando?: boolean
	/** O Dono cadastra para o corretor com menos clientes: só o subtítulo muda. */
	doDono?: boolean
	/** "Abrir o cliente" clicado, com a tela do cliente a caminho: o diálogo não fecha nem envia mais. */
	indo?: boolean
	/** O erro que não é de campo (a API fora, a sessão, a permissão). */
	erro?: string
	aoMudar?: (campo: CampoDeTextoDoLead, valor: string) => void
	/** A caixa "O cliente autorizou a consulta de crédito" (LGPD), obrigatória. */
	aoConsentir?: (marcado: boolean) => void
	aoCancelar?: () => void
	aoCadastrar?: () => void
}

/**
 * B01 · Novo lead (task 18). O pen desenha só o botão verde da navbar (`xaHtp`, "Novo lead"), não o
 * diálogo: este é o mínimo coerente com os outros diálogos do Hub (`Dialogo`, campos da B14), até o
 * desenho chegar.
 *
 * Enquanto envia, os campos ficam `readOnly` (não `disabled`, que tiraria o foco de dentro do diálogo)
 * e o diálogo não fecha: o que se lê é o que foi enviado.
 */
export function DialogoDeNovoLead(props: DialogoDeNovoLeadProps) {
	const { valores, erros, enviando } = props
	const campo = (nome: CampoDeTextoDoLead) => ({
		value: valores[nome],
		erro: erros[nome],
		readOnly: enviando,
		onChange: (e: { target: { value: string } }) => props.aoMudar?.(nome, e.target.value),
	})
	return (
		<Dialogo
			topo={107}
			icone={UserPlus}
			tom="navy"
			titulo="Novo lead"
			subtitulo={
				props.doDono
					? 'A pessoa vai para o corretor com menos clientes e aparece na fila de leads dele'
					: 'A pessoa entra na sua carteira e aparece em Meus leads para o primeiro contato'
			}
			erro={props.erro}
			bloqueado={enviando || props.indo}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: 'Cadastrar lead',
				icone: UserPlus,
				carregando: enviando,
				aoClicar: props.indo ? undefined : props.aoCadastrar,
			}}
		>
			<Campo
				rotulo="Nome completo"
				icone={User}
				autoComplete="off"
				placeholder="Nome da pessoa"
				{...campo('nome')}
			/>
			<Campo rotulo="CPF" icone={IdCard} inputMode="numeric" placeholder="000.000.000-00" {...campo('cpf')} />
			{props.aoAbrirExistente ? (
				<LinkDeAcao aoClicar={props.aoAbrirExistente} carregando={props.indo}>
					Abrir o cliente
				</LinkDeAcao>
			) : null}
			<Campo
				rotulo="Telefone (WhatsApp)"
				icone={Phone}
				inputMode="tel"
				placeholder="(83) 9 0000-0000"
				{...campo('telefone')}
			/>
			<Campo
				rotulo="E-mail (opcional)"
				icone={Mail}
				inputMode="email"
				placeholder="nome@exemplo.com"
				{...campo('email')}
			/>
			{/* De onde veio e o que o corretor anotou: opcionais (decisão do Gabriel, 30/09). */}
			<CampoDeEscolha
				rotulo="Origem (opcional)"
				icone={Megaphone}
				vazio="De onde a pessoa veio"
				opcoes={[...ORIGENS_DO_LEAD]}
				value={valores.origem}
				disabled={enviando}
				onChange={e => props.aoMudar?.('origem', e.target.value)}
			/>
			<AreaDeTexto
				rotulo="Observação (opcional)"
				altura={72}
				maxLength={OBSERVACAO_MAXIMA}
				placeholder="O que a pessoa procura, melhor horário para ligar…"
				value={valores.observacao}
				readOnly={enviando}
				ajuda={erros.observacao}
				onChange={e => props.aoMudar?.('observacao', e.target.value)}
			/>
			{/* Com o bureau, o cadastro consulta o crédito sozinho: a autorização vem antes (decisão de 30/09). */}
			<CampoDeConfirmacao
				rotulo="O cliente autorizou a consulta de crédito"
				marcado={valores.consentimento}
				erro={erros.consentimento}
				aoMarcar={enviando ? undefined : props.aoConsentir}
			/>
			{erros.consentimento ? (
				// a mesma pintura do erro de campo (`.dwhub-campo[data-erro]`), lida junto pelo leitor de tela
				<div className="dwhub-campo" data-erro role="alert">
					<p className="dwhub-campo-ajuda">{erros.consentimento}</p>
				</div>
			) : null}
		</Dialogo>
	)
}
