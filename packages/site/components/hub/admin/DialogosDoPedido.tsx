import {
	Ban,
	Calendar,
	Check,
	Inbox,
	Info,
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
} from 'lucide-react'
import type { ReactNode } from 'react'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Campo } from '../Campo'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Nota } from '../Nota'
import {
	CANAL_DA_RESPOSTA,
	CANAL_DO_PEDIDO,
	type MEIO_DE_CONFIRMACAO,
	MOTIVO_DE_RECUSA,
	TIPO_DO_PEDIDO,
	type TipoDoPedido,
} from './rotulosDoPedido'

type TomDoIcone = 'navy' | 'warn' | 'green' | 'danger'

interface CascaProps {
	/** Onde o pen põe o diálogo (`data-topo`). */
	topo: 79 | 107 | 161 | 199 | 203 | 253
	icone: LucideIcon
	tom: TomDoIcone
	titulo: string
	subtitulo: string
	primario: { rotulo: string; icone: LucideIcon; desabilitado?: boolean; aoClicar?: () => void }
	aoCancelar?: () => void
	/** A mensagem de erro da API, acima do rodapé. */
	erro?: string
	children: ReactNode
}

/** A casca dos diálogos dos pedidos: o diálogo do B03/C07 (rH3fM), corpo com gap 18. */
function Casca(props: CascaProps) {
	const Icone = props.icone
	return (
		<div className="dwhub-fundo-escurecido" data-topo={props.topo}>
			<div className="dwhub-dialogo" role="dialog" aria-modal="true" aria-labelledby="dwhub-dialogo-titulo">
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom={props.tom === 'navy' ? undefined : props.tom}>
						<Icone size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id="dwhub-dialogo-titulo">{props.titulo}</h2>
						<p>{props.subtitulo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo" data-respiro="18">
					{props.children}
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" aoClicar={props.aoCancelar}>
						Cancelar
					</Botao>
					<Botao
						variante="primario"
						icone={props.primario.icone}
						desabilitado={props.primario.desabilitado}
						aoClicar={props.primario.aoClicar}
					>
						{props.primario.rotulo}
					</Botao>
				</footer>
			</div>
		</div>
	)
}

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
		<Casca
			topo={107}
			icone={Inbox}
			tom="navy"
			titulo="Registrar pedido do titular"
			subtitulo="Só a DW registra · o prazo de 15 dias corridos conta do recebimento"
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.registrando ? 'Registrando…' : 'Registrar pedido',
				icone: Plus,
				desabilitado: props.podeRegistrar === false || props.registrando,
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
				value={v.descricao}
				onChange={e => props.aoMudar?.('descricao', e.target.value)}
			/>
		</Casca>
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
		<Casca
			topo={203}
			icone={ShieldCheck}
			tom="navy"
			titulo="Confirmar identidade"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.confirmando ? 'Confirmando…' : 'Confirmar identidade',
				icone: ShieldCheck,
				desabilitado: !props.meio || props.confirmando,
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
		</Casca>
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
		<Casca
			topo={199}
			icone={Pause}
			tom="warn"
			titulo="Aguardar o titular"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.pausando ? 'Pausando…' : 'Pausar prazo',
				icone: Pause,
				desabilitado: !props.texto.trim() || props.pausando,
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
				value={props.texto}
				onChange={e => props.aoEscrever?.(e.target.value)}
			/>
			<Nota tom="warn" icone={Timer}>
				{props.aviso}
			</Nota>
		</Casca>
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
	enviando?: boolean
	erro?: string
	aoEscrever?: (texto: string) => void
	aoEscolherCanal?: (canal: CanalDaResposta) => void
	aoCancelar?: () => void
	aoEnviar?: () => void
}) {
	const semEmail = props.email === null
	return (
		<Casca
			topo={161}
			icone={Send}
			tom="green"
			titulo="Enviar resposta"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.enviando ? 'Enviando…' : 'Enviar resposta',
				icone: Send,
				desabilitado: !props.texto.trim() || (semEmail && !props.canal) || props.enviando,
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
				value={props.texto}
				onChange={e => props.aoEscrever?.(e.target.value)}
			/>
			<Nota icone={Lock}>Depois de enviada, a resposta não pode ser editada.</Nota>
		</Casca>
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
	/** Antes da identidade confirmada, ou com o prazo pausado, só vale "Identidade não confirmada". */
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
		<Casca
			topo={79}
			icone={Ban}
			tom="danger"
			titulo="Recusar pedido"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.recusando ? 'Recusando…' : 'Recusar e responder',
				icone: Ban,
				desabilitado:
					!props.motivo ||
					!props.complemento.trim() ||
					!props.texto.trim() ||
					(props.semEmail && !props.canal) ||
					props.recusando,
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
				value={props.texto}
				onChange={e => props.aoEscrever?.(e.target.value)}
			/>
		</Casca>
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
		<Casca
			topo={253}
			icone={MessageSquare}
			tom="navy"
			titulo="Comentário interno"
			subtitulo={props.titular}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.comentando ? 'Comentando…' : 'Comentar',
				icone: MessageSquare,
				desabilitado: !props.texto.trim() || props.comentando,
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
				value={props.texto}
				onChange={e => props.aoEscrever?.(e.target.value)}
			/>
		</Casca>
	)
}
