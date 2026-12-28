import { CalendarDays, Check, PowerOff, Send } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import {
	barrasDosDesfechos,
	CAIXA_DO_DIRECT,
	type DudaLida,
	foraDoHorario,
	marcasDoEixo,
	parteQueVirouLead,
	tempoDeResposta,
} from '@/lib/hub/duda'
import { duracaoDesde } from '@/lib/hub/formatar'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Dialogo } from '../Dialogo'
import { Painel } from '../Painel'
import { type OpcaoDoSeletor, Seletor } from '../Seletor'
import { TelaHub } from '../TelaHub'
import { AbasDeLeads } from './AbasDeLeads'
import { NAVBAR_DO_GERENTE } from './navbar'

export interface DudaProps {
	iniciais: string
	dados: DudaLida
	agora: Date
	mes: OpcaoDoSeletor
	meses: readonly OpcaoDoSeletor[]
	aoTrocarMes?: (mes: string) => void
	/** Desligar abre a confirmação; ligar vai direto. */
	aoMudarChave?: () => void
	mudandoChave?: boolean
	aoResolver?: (id: string) => void
	/** O id de quem está saindo da lista. */
	resolvendo?: string | null
	refDaEspera?: Ref<HTMLHeadingElement>
	sobreposicao?: ReactNode
}

/** A aba Duda (task 130.5): o desenho é o esboço aprovado na task, sem nó no pen. */
export function Duda(props: DudaProps) {
	const { dados } = props
	return (
		<TelaHub navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais: props.iniciais }}>
			<Cabecalho titulo="Leads">
				<AbasDeLeads ativa="duda" />
				<div className="dwhub-duda-controles">
					<Chave dados={dados} mudando={props.mudandoChave} aoMudar={props.aoMudarChave} />
					<Seletor
						icone={CalendarDays}
						nome="Escolher o mês"
						rotulo={props.mes.rotulo}
						opcoes={props.meses}
						aoEscolher={mes => props.aoTrocarMes?.(mes)}
					/>
				</div>
			</Cabecalho>
			<dl className="dwhub-duda-numeros">
				<Numero nome="Conversas" valor={dados.conversas} detalhe="pelo Direct do Instagram" />
				<Numero
					nome="Primeira resposta"
					valor={tempoDeResposta(dados.primeiraRespostaSegundos)}
					detalhe={
						dados.primeiraRespostaSegundos === null ? 'sem resposta no mês' : 'metade chega antes disso'
					}
				/>
				<Numero nome="Fora do horário" valor={dados.foraDoHorario} detalhe="das 18h às 8h" />
				<Numero nome="Viraram lead" valor={dados.viraramLead} detalhe={parteQueVirouLead(dados)} />
			</dl>
			<div className="dwhub-duda-quadro">
				<PorHora dados={dados} />
				<Painel titulo="Como as conversas terminaram">
					<ul className="dwhub-duda-desfechos">
						{barrasDosDesfechos(dados.desfechos).map(({ id, rotulo, total, largura }) => (
							<li key={id}>
								<span>{rotulo}</span>
								<span className="dwhub-duda-trilho">
									<span className="dwhub-duda-barra" style={{ width: `${largura}%` }} />
									<strong>{total}</strong>
								</span>
							</li>
						))}
					</ul>
				</Painel>
				<Espera {...props} />
			</div>
			{props.sobreposicao}
		</TelaHub>
	)
}

function Numero({ nome, valor, detalhe }: { nome: string; valor: string | number; detalhe: string }) {
	return (
		<div>
			<dt>{nome}</dt>
			<dd>
				<strong>{valor}</strong>
				{detalhe}
			</dd>
		</div>
	)
}

/** Com a variável do servidor desligada, a chave não manda em nada: aparece desligada e travada. */
export function Chave({
	dados: { ligada, ligadaNoServidor },
	mudando,
	aoMudar,
}: {
	dados: Pick<DudaLida, 'ligada' | 'ligadaNoServidor'>
	mudando?: boolean
	aoMudar?: () => void
}) {
	const falando = ligada && ligadaNoServidor
	return (
		<label
			className="dwhub-duda-chave"
			data-desabilitado={!ligadaNoServidor || undefined}
			aria-busy={mudando || undefined}
		>
			<input
				type="checkbox"
				role="switch"
				className="dwhub-interruptor"
				aria-checked={falando}
				checked={falando}
				disabled={!ligadaNoServidor}
				onChange={() => aoMudar?.()}
			/>
			{/* no celular o nome fica só para o leitor de tela */}
			{ligadaNoServidor ? <span className="dwhub-duda-chave-nome">Duda</span> : 'Duda desligada no servidor'}
		</label>
	)
}

function PorHora({ dados: { porHora, conversas, foraDoHorario: fora } }: { dados: DudaLida }) {
	const marcas = marcasDoEixo(porHora)
	const topo = marcas[0] ?? 1
	return (
		<Painel titulo="A que horas as pessoas chamam">
			{conversas === 0 ? (
				<p className="dwhub-estado">Ninguém falou com a Duda neste mês.</p>
			) : (
				<div className="dwhub-duda-horas">
					<ul className="dwhub-duda-legenda">
						<li data-fora>Fora do horário, {fora}</li>
						<li>Das 8h às 18h, {conversas - fora}</li>
					</ul>
					<div className="dwhub-duda-grafico">
						<div className="dwhub-duda-eixo" aria-hidden="true">
							{marcas.map(marca => (
								<span key={marca}>{marca}</span>
							))}
						</div>
						<ol>
							{porHora.map((total, hora) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: o índice é a hora do dia
								<li key={hora} title={`${hora}h: ${total}`}>
									<span className="dwhub-sr">
										{hora}h: {total}
									</span>
									<span
										className="dwhub-duda-coluna"
										data-fora={foraDoHorario(hora) || undefined}
										style={{ height: `${(total / topo) * 100}%` }}
									/>
									{hora % 3 === 0 ? (
										<span className="dwhub-duda-hora" aria-hidden="true">
											{hora}h
										</span>
									) : null}
								</li>
							))}
						</ol>
					</div>
				</div>
			)}
		</Painel>
	)
}

/** Quem espera agora, em qualquer mês. */
function Espera({ dados: { esperando }, agora, aoResolver, resolvendo, refDaEspera }: DudaProps) {
	return (
		<Painel
			titulo="Esperando alguém da equipe"
			subtitulo="A Duda parou nestas conversas e só volta 24 h depois da última resposta da equipe."
			refDoTitulo={refDaEspera}
		>
			{esperando.length === 0 ? (
				<p className="dwhub-estado">Ninguém esperando agora.</p>
			) : (
				<div className="dwhub-duda-espera">
					<ul>
						{esperando.map(({ id, nome, username, motivo, desde }) => (
							<li key={id}>
								<div>
									<h3>{nome}</h3>
									<p>{motivo}</p>
									{username && nome !== `@${username}` ? <p>@{username}</p> : null}
								</div>
								<div className="dwhub-duda-espera-lado">
									<span>
										<span className="dwhub-sr">Espera há </span>
										{duracaoDesde(new Date(desde), agora)}
									</span>
									<Botao
										variante="secundario"
										baixo
										icone={Check}
										carregando={resolvendo === id}
										inerte={!!resolvendo && resolvendo !== id}
										aoClicar={() => aoResolver?.(id)}
									>
										Já resolvi
										<span className="dwhub-sr"> o atendimento de {nome}</span>
									</Botao>
								</div>
							</li>
						))}
					</ul>
					<a
						className="dwhub-botao"
						data-variante="secundario"
						href={CAIXA_DO_DIRECT}
						target="_blank"
						rel="noreferrer"
					>
						<Send size={18} aria-hidden />
						Responder no Direct
						<span className="dwhub-sr"> (abre o Instagram em outra aba)</span>
					</a>
				</div>
			)}
		</Painel>
	)
}

/** Só desligar pergunta: cala a Duda para todo mundo que escrever. */
export function DialogoDeDesligar(props: {
	desligando?: boolean
	erro?: string
	aoCancelar: () => void
	aoDesligar: () => void
}) {
	return (
		<Dialogo
			topo={280}
			icone={PowerOff}
			tom="warn"
			titulo="Desligar a Duda no Direct?"
			subtitulo="Vale para todas as conversas, a partir de agora."
			primario={{
				rotulo: 'Desligar',
				icone: PowerOff,
				carregando: props.desligando,
				aoClicar: props.aoDesligar,
			}}
			bloqueado={props.desligando}
			erro={props.erro}
			aoCancelar={props.aoCancelar}
		>
			<p className="dwhub-duda-aviso">
				Quem escrever fica sem resposta até a equipe responder pelo Instagram. As mensagens continuam
				guardadas. Quando você religar, a Duda responde só à próxima mensagem de cada pessoa.
			</p>
		</Dialogo>
	)
}
