import { Check, MessageSquareOff } from 'lucide-react'
import type { TipoDaG04 } from '@/lib/hub/alertas'
import { ErroFlutuante } from '../AvisoFlutuante'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Colunas } from '../Colunas'
import type { AreaHub } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'

/** `FREQUENCIAS_EMAIL` da API (`shared/notificacao/enums.ts`). */
export type Frequencia = 'NA_HORA' | 'RESUMO_DIARIO'

const FREQUENCIAS: { id: Frequencia; titulo: string; detalhe: string }[] = [
	{ id: 'NA_HORA', titulo: 'Na hora', detalhe: 'Um e-mail por evento' },
	{ id: 'RESUMO_DIARIO', titulo: 'Resumo diário', detalhe: 'Um e-mail às 8 h com tudo do dia' },
]

export interface LinhaDeAlerta {
	/** O tipo da API; um tipo que o site ainda não conhece chega com o próprio código. */
	tipo: TipoDaG04 | string
	titulo: string
	detalhe: string
	ligado: boolean
}

export interface AlertasProps {
	iniciais: string
	/** O menu de quem abre: a G04 é de todo papel interno. Sem ele, o menu completo, como o pen. */
	areas?: AreaHub[]
	linhas: LinhaDeAlerta[]
	frequencia: Frequencia
	salvando?: boolean
	erro?: string
	aoAlternar?: (tipo: string) => void
	aoEscolherFrequencia?: (frequencia: Frequencia) => void
	aoSalvar?: () => void
}

type CorpoProps = Omit<AlertasProps, 'iniciais' | 'areas' | 'aoSalvar'>

/** O corpo da G04: a lista dos alertas e, ao lado, a frequência, como o pen. */
function CorpoDosAlertas(props: CorpoProps) {
	return (
		<Colunas larguraLateral={400} lateral={<FrequenciaDosAlertas {...props} />}>
			<ListaDosAlertas {...props} />
		</Colunas>
	)
}

function FrequenciaDosAlertas(props: CorpoProps) {
	return (
		<>
			<Painel titulo="Frequência" subtitulo="Como os avisos chegam">
				<fieldset className="dwhub-opcoes" data-respiro="20" aria-label="Frequência">
					{/* Sem legenda visível: o pen usa o título do painel. */}
					{FREQUENCIAS.map(f => (
						<label
							key={f.id}
							className="dwhub-opcao"
							data-slot="opcao"
							data-escolhida={props.frequencia === f.id || undefined}
						>
							<input
								type="radio"
								name="frequencia"
								value={f.id}
								checked={props.frequencia === f.id}
								aria-disabled={props.salvando || undefined}
								onChange={() => props.aoEscolherFrequencia?.(f.id)}
							/>
							<span className="dwhub-opcao-marca">
								{props.frequencia === f.id ? <Check size={12} strokeWidth={3} /> : null}
							</span>
							<span className="dwhub-opcao-copy">
								<strong>{f.titulo}</strong>
								<span>{f.detalhe}</span>
							</span>
						</label>
					))}
				</fieldset>
			</Painel>
			<p className="dwhub-regra" data-respiro="16">
				<MessageSquareOff size={19} />
				<span>
					Nenhum alerta operacional sai por WhatsApp. Ele é o contato direto da equipe e com o cliente.
				</span>
			</p>
		</>
	)
}

function ListaDosAlertas(props: CorpoProps) {
	return (
		<Painel titulo="Quando avisar por e-mail" subtitulo="Os alertas do Hub">
			<div className="dwhub-lista">
				{props.linhas.map(linha => (
					<label
						key={linha.tipo}
						className="dwhub-interruptor-linha"
						data-respiro="13"
						data-desabilitado={props.salvando || undefined}
					>
						<span className="dwhub-linha-acao-copy">
							<strong>{linha.titulo}</strong>
							<span>{linha.detalhe}</span>
						</span>
						<input
							type="checkbox"
							role="switch"
							className="dwhub-interruptor"
							data-slot="interruptor"
							aria-checked={linha.ligado}
							checked={linha.ligado}
							// `aria-disabled`, não `disabled`: o nativo tira o foco de quem acabou de apertar no teclado
							aria-disabled={props.salvando || undefined}
							onChange={() => props.aoAlternar?.(linha.tipo)}
						/>
					</label>
				))}
			</div>
			{props.erro ? (
				<p className="dwhub-erro" role="alert">
					{props.erro}
				</p>
			) : null}
		</Painel>
	)
}

/**
 * G04 · Configurações de alertas por e-mail (ANxCt). Desde a task 124 a rota `/dwhub/alertas` leva ao Meu perfil, onde
 * os alertas são a seção Preferências (`PreferenciasDeAlertas`); a tela fica pela story que a régua mede contra o pen.
 */
export function Alertas(props: AlertasProps) {
	return (
		<TelaHub
			navbar={{
				// O pen destaca "Visão geral": a G04 não é área do menu, como a G05.
				ativa: 'visao-geral',
				areas: props.areas,
				iniciais: props.iniciais,
			}}
		>
			<Cabecalho
				titulo="Alertas por e-mail"
				subtitulo="Vale só para o seu usuário. Desligar o e-mail não esconde nada no Hub."
			>
				<BotaoSalvarAlertas salvando={props.salvando} aoSalvar={props.aoSalvar} />
			</Cabecalho>
			<CorpoDosAlertas {...props} />
		</TelaHub>
	)
}

function BotaoSalvarAlertas({ salvando, aoSalvar }: Pick<AlertasProps, 'salvando' | 'aoSalvar'>) {
	return (
		<Botao variante="primario" icone={Check} desabilitado={salvando} aoClicar={aoSalvar}>
			{salvando ? 'Salvando…' : 'Salvar alertas'}
		</Botao>
	)
}

/**
 * Meu perfil · Preferências (task 124): a G04 como seção, ocupando a largura da grade. A frequência vem acima da
 * lista, com as opções lado a lado: na lateral, como na G04, deixava vazia a coluna ao lado da lista. Sem botão de
 * salvar: cada mudança grava na hora, e o aviso de status diz quando está gravando.
 */
export function PreferenciasDeAlertas(props: Omit<AlertasProps, 'iniciais' | 'areas' | 'aoSalvar'>) {
	return (
		<section className="dwhub-perfil-preferencias" aria-label="Preferências">
			{/* o cabeçalho de página, com h2: o h1 da tela é o nome no cabeçalho de identidade */}
			<header className="dwhub-cabecalho">
				<div className="dwhub-cabecalho-copy">
					<h2>Preferências</h2>
					<p>Os alertas por e-mail, gravados a cada mudança. Desligar o e-mail não esconde nada no Hub.</p>
				</div>
				{/* montado sempre: o leitor de tela só anuncia o status que muda dentro de um nó que já existia */}
				<p className="dwhub-dialogo-explicacao" role="status">
					{props.salvando ? 'Salvando…' : null}
				</p>
			</header>
			<FrequenciaDosAlertas {...props} />
			{/* o erro flutua: no pé da lista ficava longe do interruptor que voltou (review da PR) */}
			<ListaDosAlertas {...props} erro={undefined} />
			<ErroFlutuante texto={props.erro} />
		</section>
	)
}
