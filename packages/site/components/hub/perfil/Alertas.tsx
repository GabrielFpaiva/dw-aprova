import { Check, MessageSquareOff, Plus } from 'lucide-react'
import type { TipoDaG04 } from '@/lib/hub/alertas'
import { pendente } from '@/lib/hub/pendencias'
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

/** G04 · Configurações de alertas por e-mail (ANxCt). */
export function Alertas(props: AlertasProps) {
	return (
		<TelaHub
			navbar={{
				// O pen destaca "Visão geral": a G04 não é área do menu, como a G05.
				ativa: 'visao-geral',
				areas: props.areas,
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: { rotulo: 'Nova ação', icone: Plus, aoClicar: pendente('nova-acao-sem-definicao') },
			}}
		>
			<Cabecalho
				titulo="Alertas por e-mail"
				subtitulo="Vale só para o seu usuário. No Hub você continua vendo tudo na central de notificações."
			>
				<Botao variante="primario" icone={Check} desabilitado={props.salvando} aoClicar={props.aoSalvar}>
					{props.salvando ? 'Salvando…' : 'Salvar alertas'}
				</Botao>
			</Cabecalho>
			<Colunas
				larguraLateral={400}
				lateral={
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
								Nenhum alerta operacional sai por WhatsApp. O WhatsApp é só o canal do cliente com o corretor.
							</span>
						</p>
					</>
				}
			>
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
									disabled={props.salvando}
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
			</Colunas>
		</TelaHub>
	)
}
