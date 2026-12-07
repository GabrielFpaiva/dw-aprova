import {
	Ban,
	Calendar,
	Check,
	Inbox,
	Info,
	Link2Off,
	List,
	Lock,
	type LucideIcon,
	Mail,
	MessageCircle,
	MessageSquare,
	MessageSquareText,
	Pause,
	Plus,
	Search,
	Send,
	ShieldCheck,
	Timer,
	Trash2,
} from 'lucide-react'
import {
	erroDoLimite,
	LIMITE_DO_COMPLEMENTO,
	LIMITE_DO_TEXTO,
	LIMITE_DO_TEXTO_DA_RESPOSTA,
} from '@/lib/hub/pedidoDoTitular'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Campo } from '../Campo'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'
import { Nota } from '../Nota'
import {
	CANAL_DA_RESPOSTA,
	CANAL_DO_PEDIDO,
	type MEIO_DE_CONFIRMACAO,
	MOTIVO_DE_RECUSA,
	TIPO_DO_PEDIDO,
	type TipoDoPedido,
} from './rotulosDoPedido'

/** Radios no formato C07 · Finalidade (HvV2S). */
function Opcoes<T extends string>({
	legenda,
	nome,
	opcoes,
	escolhida,
	aoEscolher,
}: {
	legenda: string
	nome: string
	opcoes: { id: T; rotulo: string }[]
	escolhida: T | null
	aoEscolher?: (id: T) => void
}) {
	return (
		<fieldset className="dwhub-opcoes">
			<legend>{legenda}</legend>
			{opcoes.map(o => (
				<label
					key={o.id}
					className="dwhub-opcao"
					data-slot="opcao"
					data-escolhida={escolhida === o.id || undefined}
				>
					<input
						type="radio"
						name={nome}
						value={o.id}
						checked={escolhida === o.id}
						onChange={() => aoEscolher?.(o.id)}
					/>
					<span className="dwhub-opcao-marca">
						{escolhida === o.id ? <Check size={11} strokeWidth={3} /> : null}
					</span>
					{o.rotulo}
				</label>
			))}
		</fieldset>
	)
}

const opcoesDe = <T extends string>(rotulos: Record<T, string>) =>
	(Object.keys(rotulos) as T[]).map(id => ({ valor: id, rotulo: rotulos[id] }))

// ── A15.1 ──────────────────────────────────────────────────────────────────────────────────

export interface RegistrarPedidoValores {
	/** O titular escolhido, já escrito: "Ana Paula Santos · CPF •••.982.•••-••". */
	titular: string
	tipo: TipoDoPedido
	canal: keyof typeof CANAL_DO_PEDIDO
	/** "23/09/2026" */
	recebidoEm: string
	descricao: string
}

export interface RegistrarPedidoProps {
	valores: RegistrarPedidoValores
	/** "Quando o titular pediu. O prazo vence em 08/10/2026." */
	ajudaDoRecebimento: string
	/** Os titulares achados pela busca, abaixo do campo. */
	sugestoes?: { id: string; rotulo: string }[]
	/** A busca de titular em andamento, sem resultado ou com erro: uma linha embaixo do campo diz qual. */
	situacaoDaBusca?: 'buscando' | 'nada' | 'erro' | null
	registrando?: boolean
	erro?: string
	aoMudar?: <K extends keyof RegistrarPedidoValores>(campo: K, valor: RegistrarPedidoValores[K]) => void
	aoEscolherTitular?: (id: string) => void
	aoCancelar?: () => void
	aoRegistrar?: () => void
	podeRegistrar?: boolean
}

/** A15.1 · Registrar pedido do titular (j7t56h). */
export function RegistrarPedido(props: RegistrarPedidoProps) {
	const v = props.valores
	return (
		<Dialogo
			topo={107}
			icone={Inbox}
			tom="navy"
			titulo="Registrar pedido do titular"
			subtitulo="Só a DW registra · o prazo de 15 dias corridos conta do recebimento"
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.registrando}
			primario={{
				carregando: props.registrando,
				rotulo: props.registrando ? 'Registrando…' : 'Registrar pedido',
				icone: Plus,
				desabilitado: props.podeRegistrar === false || !!erroDoLimite(v.descricao, LIMITE_DO_TEXTO),
				aoClicar: props.aoRegistrar,
			}}
		>
			<div>
				<Campo
					rotulo="Titular"
					icone={Search}
					ajuda="Cliente ou lead. Busque pelo nome ou pelo CPF."
					value={v.titular}
					onChange={e => props.aoMudar?.('titular', e.target.value)}
				/>
				{props.sugestoes?.length ? (
					<ul className="dwhub-sugestoes">
						{props.sugestoes.map(s => (
							<li key={s.id}>
								<button type="button" onClick={() => props.aoEscolherTitular?.(s.id)}>
									{s.rotulo}
								</button>
							</li>
						))}
					</ul>
				) : null}
				{props.situacaoDaBusca ? (
					<p
						className="dwhub-sugestoes-estado"
						role={props.situacaoDaBusca === 'erro' ? 'alert' : 'status'}
						aria-busy={props.situacaoDaBusca === 'buscando' || undefined}
					>
						{props.situacaoDaBusca === 'buscando'
							? 'Buscando…'
							: props.situacaoDaBusca === 'nada'
								? 'Ninguém com esse nome, CPF ou WhatsApp.'
								: 'Não deu para buscar agora. Tente de novo.'}
					</p>
				) : null}
			</div>
			<div className="dwhub-formulario-linha">
				<CampoDeEscolha
					rotulo="Tipo do pedido"
					icone={List}
					opcoes={opcoesDe(TIPO_DO_PEDIDO)}
					value={v.tipo}
					onChange={e => props.aoMudar?.('tipo', e.target.value as TipoDoPedido)}
				/>
				<CampoDeEscolha
					rotulo="Chegou por"
					icone={MessageCircle}
					opcoes={opcoesDe(CANAL_DO_PEDIDO)}
					value={v.canal}
					onChange={e => props.aoMudar?.('canal', e.target.value as RegistrarPedidoValores['canal'])}
				/>
			</div>
			<Campo
				rotulo="Recebido em"
				icone={Calendar}
				ajuda={props.ajudaDoRecebimento}
				value={v.recebidoEm}
				onChange={e => props.aoMudar?.('recebidoEm', e.target.value)}
			/>
			<AreaDeTexto
				rotulo="O que o titular pediu"
				icone={MessageSquareText}
				altura={88}
				erro={erroDoLimite(v.descricao, LIMITE_DO_TEXTO)}
				value={v.descricao}
				onChange={e => props.aoMudar?.('descricao', e.target.value)}
			/>
		</Dialogo>
	)
}

// ── A16.1 ──────────────────────────────────────────────────────────────────────────────────

export type MeioDeConfirmacao = keyof typeof MEIO_DE_CONFIRMACAO

const MEIOS: { id: MeioDeConfirmacao; rotulo: string }[] = [
	{ id: 'CONTATO_CADASTRADO', rotulo: 'Contato cadastrado — veio do telefone ou e-mail do cadastro' },
	{ id: 'DOCUMENTO_CONFERIDO', rotulo: 'Documento conferido — o titular mostrou um documento' },
]

/** A16.1 · Confirmar identidade (c41Nn). */
export function ConfirmarIdentidade(props: {
	/** "Rafael Menezes · CPF •••.521.•••-••" */
	titular: string
	meio: MeioDeConfirmacao | null
	confirmando?: boolean
	erro?: string
	aoEscolher?: (meio: MeioDeConfirmacao) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}) {
	return (
		<Dialogo
			topo={203}
			icone={ShieldCheck}
			tom="navy"
			titulo="Confirmar identidade"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.confirmando}
			primario={{
				carregando: props.confirmando,
				rotulo: props.confirmando ? 'Confirmando…' : 'Confirmar identidade',
				icone: ShieldCheck,
				desabilitado: !props.meio,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				Como você conferiu que quem pede é o próprio titular? Não guardamos cópia do documento.
			</p>
			<Opcoes
				legenda="Meio de confirmação"
				nome="meio"
				opcoes={MEIOS}
				escolhida={props.meio}
				aoEscolher={props.aoEscolher}
			/>
			<Nota icone={ShieldCheck}>Registro imutável · entra no histórico e na auditoria com o seu nome.</Nota>
		</Dialogo>
	)
}

// ── A16.2 ──────────────────────────────────────────────────────────────────────────────────

/** A16.2 · Aguardar o titular (YnG4w): o prazo para enquanto a DW espera. */
export function PausarPedido(props: {
	titular: string
	texto: string
	/** "Hoje faltam 13 dias. Ao retomar, …" */
	aviso: string
	pausando?: boolean
	erro?: string
	aoEscrever?: (texto: string) => void
	aoCancelar?: () => void
	aoPausar?: () => void
}) {
	return (
		<Dialogo
			topo={199}
			icone={Pause}
			tom="warn"
			titulo="Aguardar o titular"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.pausando}
			primario={{
				carregando: props.pausando,
				rotulo: props.pausando ? 'Pausando…' : 'Pausar prazo',
				icone: Pause,
				desabilitado: !props.texto.trim() || !!erroDoLimite(props.texto, LIMITE_DO_TEXTO),
				aoClicar: props.aoPausar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				O prazo para enquanto o pedido espera o titular e volta a correr quando você retomar.
			</p>
			<AreaDeTexto
				rotulo="O que o titular precisa enviar (obrigatório)"
				icone={MessageSquareText}
				altura={88}
				ajuda="Fica no histórico do pedido."
				erro={erroDoLimite(props.texto, LIMITE_DO_TEXTO)}
				value={props.texto}
				onChange={e => props.aoEscrever?.(e.target.value)}
			/>
			<Nota tom="warn" icone={Timer}>
				{props.aviso}
			</Nota>
		</Dialogo>
	)
}

// ── A16.4 ──────────────────────────────────────────────────────────────────────────────────

export type CanalDaResposta = keyof typeof CANAL_DA_RESPOSTA

/** A16.4 · Enviar resposta (RJzqU). Sem e-mail cadastrado, pede o canal por onde a resposta saiu. */
export function ResponderPedido(props: {
	titular: string
	/** O e-mail cadastrado; nulo quando o titular não tem. */
	email: string | null
	texto: string
	canal: CanalDaResposta | null
	/** Eliminação de um lead sem cliente: a API apaga o lead junto com a resposta (D-35; fora do pen, só nesse caso). */
	apagaOLead?: boolean
	/**
	 * Só no pedido de eliminação (fora do pen, só nesse caso): as conversas do Instagram que a API apaga junto com a resposta, e
	 * as do mesmo WhatsApp que não estão ligadas ao titular e ficam. Sem o campo (a API de antes), nada é apagado.
	 */
	conversas?: { ligadas: number; soltas: number } | null
	enviando?: boolean
	erro?: string
	aoEscrever?: (texto: string) => void
	aoEscolherCanal?: (canal: CanalDaResposta) => void
	aoCancelar?: () => void
	aoEnviar?: () => void
}) {
	const semEmail = props.email === null
	const { conversas } = props
	/** Vincular a um cliente o lead que está sendo apagado impediria a exclusão: a nota das soltas não manda isso a ele. */
	const dono = props.apagaOLead ? 'lead' : 'titular'
	return (
		<Dialogo
			topo={161}
			icone={Send}
			tom="green"
			titulo="Enviar resposta"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.enviando}
			primario={{
				carregando: props.enviando,
				rotulo: props.enviando ? 'Enviando…' : 'Enviar resposta',
				icone: Send,
				desabilitado:
					!props.texto.trim() ||
					!!erroDoLimite(props.texto, LIMITE_DO_TEXTO_DA_RESPOSTA) ||
					(semEmail && !props.canal),
				aoClicar: props.aoEnviar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				{semEmail
					? 'O titular não tem e-mail cadastrado. Entregue a resposta por outro canal e registre qual.'
					: 'A resposta vai por e-mail e fica anexada ao pedido — é ela que o histórico mostra.'}
			</p>
			{semEmail ? (
				<CampoDeEscolha
					rotulo="Entregue por"
					icone={MessageCircle}
					opcoes={opcoesDe(CANAL_DA_RESPOSTA)}
					vazio="Escolha o canal"
					value={props.canal ?? ''}
					onChange={e => props.aoEscolherCanal?.(e.target.value as CanalDaResposta)}
				/>
			) : (
				<Campo
					rotulo="Para"
					icone={Mail}
					ajuda="E-mail cadastrado do titular."
					value={props.email ?? ''}
					readOnly
				/>
			)}
			<AreaDeTexto
				rotulo="Resposta ao titular"
				icone={MessageSquareText}
				altura={88}
				erro={erroDoLimite(props.texto, LIMITE_DO_TEXTO_DA_RESPOSTA)}
				value={props.texto}
				onChange={e => props.aoEscrever?.(e.target.value)}
			/>
			{props.apagaOLead && (
				<Nota tom="warn" icone={Trash2}>
					Enviar a resposta apaga de vez o cadastro deste lead, com o resumo e as conversas com a Duda. O
					pedido fica, sem o titular. Outros pedidos de eliminação abertos deste lead são respondidos junto,
					com o mesmo texto.
				</Nota>
			)}
			{conversas && !props.apagaOLead && (
				<Nota tom="warn" icone={Trash2}>
					{conversas.ligadas === 0
						? 'Nenhuma conversa com a Duda está ligada a este titular. A resposta não apaga nenhum dado.'
						: `Enviar a resposta apaga de vez ${conversas.ligadas === 1 ? 'a conversa' : `as ${conversas.ligadas} conversas`} do titular com a Duda no Instagram. Os outros dados não são apagados por aqui.`}
				</Nota>
			)}
			{conversas && conversas.soltas > 0 && (
				<Nota tom="warn" icone={Link2Off}>
					{`${
						conversas.soltas === 1
							? `1 conversa com o mesmo WhatsApp não está ligada a este ${dono} e vai ficar.`
							: `${conversas.soltas} conversas com o mesmo WhatsApp não estão ligadas a este ${dono} e vão ficar.`
					} ${
						props.apagaOLead
							? 'A rotina apaga cada uma 12 meses depois da última mensagem.'
							: 'Confira se é dele: se houver um lead na fila, vincule o lead ao cliente antes de responder.'
					}`}
				</Nota>
			)}
			<Nota icone={Lock}>Depois de enviada, a resposta não pode ser editada.</Nota>
		</Dialogo>
	)
}

// ── A16.5 ──────────────────────────────────────────────────────────────────────────────────

export type MotivoDaRecusa = keyof typeof MOTIVO_DE_RECUSA

/** A16.5 · Recusar pedido (rSouz). O motivo e o complemento vão na resposta ao titular. */
export function RecusarPedido(props: {
	titular: string
	motivo: MotivoDaRecusa | null
	complemento: string
	texto: string
	/** Antes da identidade confirmada (também pausado de lá), só vale "Identidade não confirmada". */
	soIdentidade?: boolean
	/** Titular sem e-mail: a recusa pede o canal por onde foi entregue (fora do pen, só nesse caso). */
	semEmail?: boolean
	canal?: CanalDaResposta | null
	aoEscolherCanal?: (canal: CanalDaResposta) => void
	recusando?: boolean
	erro?: string
	aoEscolher?: (motivo: MotivoDaRecusa) => void
	aoComplementar?: (texto: string) => void
	aoEscrever?: (texto: string) => void
	aoCancelar?: () => void
	aoRecusar?: () => void
}) {
	const motivos = (Object.keys(MOTIVO_DE_RECUSA) as MotivoDaRecusa[])
		.filter(id => !props.soIdentidade || id === 'IDENTIDADE_NAO_CONFIRMADA')
		.map(id => ({ id, rotulo: MOTIVO_DE_RECUSA[id] }))
	return (
		<Dialogo
			topo={79}
			icone={Ban}
			tom="danger"
			titulo="Recusar pedido"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.recusando}
			primario={{
				carregando: props.recusando,
				rotulo: props.recusando ? 'Recusando…' : 'Recusar e responder',
				icone: Ban,
				desabilitado:
					!props.motivo ||
					!props.complemento.trim() ||
					!props.texto.trim() ||
					!!erroDoLimite(props.complemento, LIMITE_DO_COMPLEMENTO) ||
					!!erroDoLimite(props.texto, LIMITE_DO_TEXTO_DA_RESPOSTA) ||
					(props.semEmail && !props.canal),
				aoClicar: props.aoRecusar,
			}}
		>
			<Opcoes
				legenda="Motivo (vai na resposta ao titular)"
				nome="motivo"
				opcoes={motivos}
				escolhida={props.motivo}
				aoEscolher={props.aoEscolher}
			/>
			<Campo
				rotulo="Complemento (obrigatório)"
				icone={Info}
				erro={erroDoLimite(props.complemento, LIMITE_DO_COMPLEMENTO)}
				value={props.complemento}
				onChange={e => props.aoComplementar?.(e.target.value)}
			/>
			{props.semEmail ? (
				<CampoDeEscolha
					rotulo="Entregue por"
					icone={MessageCircle}
					opcoes={opcoesDe(CANAL_DA_RESPOSTA)}
					vazio="Escolha o canal"
					value={props.canal ?? ''}
					onChange={e => props.aoEscolherCanal?.(e.target.value as CanalDaResposta)}
				/>
			) : null}
			<AreaDeTexto
				rotulo="Resposta ao titular"
				icone={MessageSquareText}
				altura={88}
				erro={erroDoLimite(props.texto, LIMITE_DO_TEXTO_DA_RESPOSTA)}
				value={props.texto}
				onChange={e => props.aoEscrever?.(e.target.value)}
			/>
		</Dialogo>
	)
}

// ── A16.8 ──────────────────────────────────────────────────────────────────────────────────

/** A16.8 · Comentário interno (aF8MN): entra no histórico; o titular não vê. */
export function ComentarPedido(props: {
	titular: string
	texto: string
	comentando?: boolean
	erro?: string
	aoEscrever?: (texto: string) => void
	aoCancelar?: () => void
	aoComentar?: () => void
}) {
	return (
		<Dialogo
			topo={253}
			icone={MessageSquare}
			tom="navy"
			titulo="Comentário interno"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.comentando}
			primario={{
				carregando: props.comentando,
				rotulo: props.comentando ? 'Comentando…' : 'Comentar',
				icone: MessageSquare,
				desabilitado: !props.texto.trim() || !!erroDoLimite(props.texto, LIMITE_DO_TEXTO),
				aoClicar: props.aoComentar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				Fica no histórico do atendimento. O titular não vê comentários internos.
			</p>
			<AreaDeTexto
				rotulo="Comentário (obrigatório)"
				icone={MessageSquareText}
				altura={88}
				erro={erroDoLimite(props.texto, LIMITE_DO_TEXTO)}
				value={props.texto}
				onChange={e => props.aoEscrever?.(e.target.value)}
			/>
		</Dialogo>
	)
}
