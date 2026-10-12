'use client'

import {
	Building2,
	CircleCheck,
	CircleX,
	DoorOpen,
	Info,
	type LucideIcon,
	MessageSquareText,
	Repeat,
	Send,
	TriangleAlert,
} from 'lucide-react'
import { type ReactNode, useRef } from 'react'
import { AreaDeTexto } from './AreaDeTexto'
import { Botao } from './Botao'
import { CampoDeConfirmacao } from './CampoDeConfirmacao'
import { CampoDeEscolha } from './CampoDeEscolha'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from './Dialogo'

/**
 * Os três diálogos da B08 (fase 1E; pen TEUzt, wJ9yy, dpig6). São da família do B13 (`p63D6Y`):
 * cabeçalho com ícone tonal, corpo com o motivo e a nota, rodapé "Voltar" e a ação. A casca é a
 * mesma do `Visita` (B13), e não a do `Dialogo` compartilhado, porque é dela que o pen copia.
 * Mora em `components/hub/`, e não em `corretor/`, porque a A06 do Gerente usa o de cancelar.
 */
interface CascaProps {
	/** Onde o pen põe o diálogo (`data-topo`): 204 com o par de seletores, 251 sem ele. */
	topo: 204 | 251
	icone: LucideIcon
	/** Tom do ícone do cabeçalho; sem tom é o navy padrão. */
	tomIcone?: 'danger' | 'warn' | 'green'
	titulo: string
	subtitulo: string
	motivo: string
	/** O rótulo do campo do motivo; o padrão é o dos três da B08. */
	rotuloDoMotivo?: string
	nota: { tom: 'info' | 'danger' | 'warn'; icone: LucideIcon; texto: string }
	acao: { rotulo: string; icone: LucideIcon; variante: 'primario' | 'destrutivo'; desabilitado: boolean }
	enviando?: boolean
	erro?: string
	aoMudarMotivo?: (motivo: string) => void
	aoVoltar?: () => void
	aoConfirmar?: () => void
	/** O que vem antes do motivo (o par de seletores da troca). */
	children?: ReactNode
}

function Casca(props: CascaProps) {
	const Icone = props.icone
	const IconeNota = props.nota.icone
	const cartao = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	// task 46: Esc é o "Voltar", menos com o envio em andamento
	useFocoDoDialogo(cartao, { aoCancelar: props.aoVoltar, bloqueado: props.enviando })
	return (
		<FundoDoDialogo topo={props.topo}>
			<CartaoDoDialogo
				ref={cartao}
				className="dwhub-dialogo"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				tabIndex={-1}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom={props.tomIcone}>
						<Icone size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>{props.titulo}</h2>
						<p id={ids.subtitulo}>{props.subtitulo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo">
					{props.children}
					<AreaDeTexto
						rotulo={props.rotuloDoMotivo ?? 'Motivo (fica na auditoria)'}
						icone={MessageSquareText}
						altura={72}
						maxLength={500}
						value={props.motivo}
						onChange={e => props.aoMudarMotivo?.(e.target.value)}
					/>
					<p className="dwhub-nota" data-tom={props.nota.tom} role="note">
						<IconeNota size={18} />
						<span>{props.nota.texto}</span>
					</p>
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" aoClicar={props.aoVoltar}>
						Voltar
					</Botao>
					<Botao
						variante={props.acao.variante}
						icone={props.acao.icone}
						desabilitado={props.acao.desabilitado}
						carregando={props.enviando}
						aoClicar={props.aoConfirmar}
					>
						{props.enviando ? 'Enviando…' : props.acao.rotulo}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}

interface ComMotivo {
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
	motivo: string
	enviando?: boolean
	/** O texto do erro da API (`mensagemDoErro`), abaixo da nota, como o `Dialogo` faz. */
	erro?: string
	aoMudarMotivo?: (motivo: string) => void
	aoVoltar?: () => void
	aoConfirmar?: () => void
}

const semMotivo = (motivo: string) => !motivo.trim()

export interface TrocarUnidadeProps extends ComMotivo {
	empreendimentos: { id: string; nome: string }[]
	empreendimentoId: string | null
	/** As unidades disponíveis do empreendimento escolhido, rotuladas "T3 · 1102". */
	unidades: { id: string; rotulo: string }[]
	unidadeNovaId: string | null
	aoEscolherEmpreendimento?: (id: string) => void
	aoEscolherUnidade?: (id: string) => void
	/** As listas ainda lendo: o campo diz "Carregando…" em vez de um "Escolha" vazio. */
	carregandoEmpreendimentos?: boolean
	carregandoUnidades?: boolean
	/** A leitura de uma das listas falhou: o campo diz, em vez de ficar vazio calado. */
	erroDasListas?: string
}

/** B08.1 · Trocar unidade (TEUzt). Trocar não aprova o crédito para a unidade nova (spec, decisão 8). */
export function TrocarUnidade(props: TrocarUnidadeProps) {
	return (
		<Casca
			topo={204}
			icone={Repeat}
			titulo="Trocar unidade"
			subtitulo={props.subtitulo}
			motivo={props.motivo}
			nota={{
				tom: 'info',
				icone: Info,
				texto:
					'Trocar de unidade não aprova o crédito para ela: a análise do banco continua valendo para a unidade nova.',
			}}
			acao={{
				rotulo: 'Trocar unidade',
				icone: Repeat,
				variante: 'primario',
				desabilitado: !props.unidadeNovaId || semMotivo(props.motivo),
			}}
			enviando={props.enviando}
			erro={props.erro}
			aoMudarMotivo={props.aoMudarMotivo}
			aoVoltar={props.aoVoltar}
			aoConfirmar={props.aoConfirmar}
		>
			<div className="dwhub-dialogo-par">
				<CampoDeEscolha
					rotulo="Empreendimento"
					icone={Building2}
					vazio={props.carregandoEmpreendimentos ? 'Carregando…' : 'Escolha'}
					opcoes={props.empreendimentos.map(e => ({ valor: e.id, rotulo: e.nome }))}
					value={props.empreendimentoId ?? ''}
					disabled={props.carregandoEmpreendimentos}
					erro={props.erroDasListas}
					onChange={e => props.aoEscolherEmpreendimento?.(e.target.value)}
				/>
				<CampoDeEscolha
					rotulo="Unidade disponível"
					icone={DoorOpen}
					vazio={props.carregandoUnidades ? 'Carregando…' : 'Escolha'}
					opcoes={props.unidades.map(u => ({ valor: u.id, rotulo: u.rotulo }))}
					value={props.unidadeNovaId ?? ''}
					disabled={!props.empreendimentoId || props.carregandoUnidades}
					onChange={e => props.aoEscolherUnidade?.(e.target.value)}
				/>
			</div>
		</Casca>
	)
}

export interface CancelarNegociacaoProps extends ComMotivo {
	/** A desistência foi pelo valor da parcela: o cliente entra no follow-up mensal (task 71). */
	pelaParcela?: boolean
	/**
	 * Sem ela, a marca não aparece: o pen (wJ9yy) não a desenha, e a story da régua fica igual a ele. As
	 * telas conectadas (B08 e A06) a passam.
	 */
	aoMarcarPelaParcela?: (marcado: boolean) => void
}

/** B08.2 · Cancelar negociação (wJ9yy), com a marca da desistência pela parcela (task 71, fora do pen). */
export function CancelarNegociacao(props: CancelarNegociacaoProps) {
	return (
		<Casca
			topo={251}
			icone={CircleX}
			tomIcone="danger"
			titulo="Cancelar negociação"
			subtitulo={props.subtitulo}
			motivo={props.motivo}
			nota={{
				tom: 'danger',
				icone: TriangleAlert,
				texto:
					'A unidade volta a ficar disponível. Se houver processo de financiamento aberto, ele é encerrado e o correspondente é avisado.',
			}}
			acao={{
				rotulo: 'Cancelar negociação',
				icone: CircleX,
				variante: 'destrutivo',
				desabilitado: semMotivo(props.motivo),
			}}
			enviando={props.enviando}
			erro={props.erro}
			aoMudarMotivo={props.aoMudarMotivo}
			aoVoltar={props.aoVoltar}
			aoConfirmar={props.aoConfirmar}
		>
			{props.aoMarcarPelaParcela ? (
				<CampoDeConfirmacao
					rotulo="Desistiu pelo valor da parcela: volto a falar com o cliente em 30 dias (follow-up mensal)"
					marcado={props.pelaParcela ?? false}
					// sem `disabled` com o envio em voo (tiraria o foco do diálogo): a troca só não vale
					aoMarcar={marcado => {
						if (!props.enviando) props.aoMarcarPelaParcela?.(marcado)
					}}
				/>
			) : null}
		</Casca>
	)
}

/**
 * B08.3 · Avisar o Gerente que o cliente quer desistir (dpig6) — depois do contrato (decisão 7a). Com um
 * aviso já mandado, a nota diz que o reaviso manda outra notificação (`notaDoReaviso`, task 44).
 */
export function AvisarDesistencia(props: ComMotivo & { nota?: string }) {
	return (
		<Casca
			topo={251}
			icone={TriangleAlert}
			tomIcone="warn"
			titulo="Avisar o Gerente que o cliente quer desistir"
			subtitulo={props.subtitulo}
			motivo={props.motivo}
			nota={{
				tom: 'warn',
				icone: TriangleAlert,
				texto: props.nota ?? 'O Gerente é avisado e decide o cancelamento. Nada muda na negociação agora.',
			}}
			acao={{
				rotulo: 'Avisar o Gerente',
				icone: Send,
				variante: 'primario',
				desabilitado: semMotivo(props.motivo),
			}}
			enviando={props.enviando}
			erro={props.erro}
			aoMudarMotivo={props.aoMudarMotivo}
			aoVoltar={props.aoVoltar}
			aoConfirmar={props.aoConfirmar}
		/>
	)
}

/**
 * D06.2 · Manter a venda (H1ikZ, task 35): o Gerente conversou com o cliente depois do aviso de desistência e
 * a venda segue. O que foi combinado é obrigatório e fica na trilha.
 */
export function ManterVenda(props: ComMotivo) {
	return (
		<Casca
			topo={251}
			icone={CircleCheck}
			tomIcone="green"
			titulo="Manter a venda"
			subtitulo={props.subtitulo}
			motivo={props.motivo}
			rotuloDoMotivo="O que foi combinado"
			nota={{
				tom: 'info',
				icone: Info,
				texto:
					'O aviso sai da sua visão geral e o corretor é avisado de que a venda segue. Se ele avisar de novo, o aviso volta.',
			}}
			acao={{
				rotulo: 'Manter venda',
				icone: CircleCheck,
				variante: 'primario',
				desabilitado: semMotivo(props.motivo),
			}}
			enviando={props.enviando}
			erro={props.erro}
			aoMudarMotivo={props.aoMudarMotivo}
			aoVoltar={props.aoVoltar}
			aoConfirmar={props.aoConfirmar}
		/>
	)
}
