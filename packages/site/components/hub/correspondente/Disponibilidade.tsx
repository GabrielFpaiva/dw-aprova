import { BadgeCheck, FolderOpen, Lock, Pause, Play, Repeat, Scale, Timer, TriangleAlert } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Avatar } from '../Avatar'
import { Cabecalho } from '../Cabecalho'
import { Colunas } from '../Colunas'
import { Indicador } from '../Indicador'
import { AREAS_DO_CORRESPONDENTE } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'

const REGRAS = [
	{
		icone: Lock,
		titulo: 'Só entra depois da negociação',
		detalhe: 'O correspondente é atribuído quando a unidade é bloqueada',
	},
	{
		icone: Scale,
		titulo: 'Vai para quem tem menos processos',
		detalhe: 'Empate é decidido de forma aleatória',
	},
	{
		icone: Repeat,
		titulo: 'Corretor ou administrador pode trocar',
		detalhe: 'A troca fica registrada na auditoria',
	},
]

export interface DisponibilidadeProps {
	iniciais: string
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	processosAtivos: { valor: number; detalhe: string }
	concluidosNoMes: { valor: number; detalhe: string }
	/** "19 dias"; o detalhe da meta sai vazio enquanto não houver meta (lacuna 6 da spec). */
	tempoMedio: { valor: string; detalhe: string }
	disponivel: boolean
	/**
	 * O aviso por e-mail de processo novo é a preferência `PROCESSO_ATRIBUIDO` da G04 (fase 1E). Fora
	 * do horário ainda não tem fonte (lacuna 5 da spec). `null` desenha o interruptor desligado e
	 * sem ação.
	 */
	avisarPorEmail: boolean | null
	foraDoHorario: boolean | null
	salvando?: boolean
	/** O erro de um dos dois interruptores, no aviso flutuante. */
	erro?: string
	aoAlternarDisponivel?: () => void
	aoAlternarAvisarPorEmail?: () => void
	equipe: { id: string; nome: string; iniciais: string; processos: number; voce: boolean }[]
	/** Mostra o aviso de maior carga e pinta a sua barra de alerta. */
	maiorCarga: boolean
}

/** C06 · Correspondente — minha disponibilidade (JD0Ua). */
export function Disponibilidade(props: DisponibilidadeProps) {
	const maximo = Math.max(1, ...props.equipe.map(p => p.processos))
	return (
		<TelaHub
			navbar={{
				// O pen destaca "Visão geral": a disponibilidade não é área do menu, e mora debaixo da visão geral.
				ativa: 'visao-geral',
				areas: AREAS_DO_CORRESPONDENTE,
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				perfilRotulo: props.perfilRotulo,
				temNotificacao: true,
				acao: {
					rotulo: props.disponivel ? 'Pausar recebimento' : 'Retomar recebimento',
					icone: props.disponivel ? Pause : Play,
					aoClicar: props.salvando ? undefined : props.aoAlternarDisponivel,
				},
			}}
		>
			<Cabecalho
				titulo="Minha disponibilidade"
				subtitulo="Processos novos entram automaticamente para quem tem menos carga"
			/>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="PROCESSOS ATIVOS"
					icone={FolderOpen}
					valor={String(props.processosAtivos.valor)}
					detalhe={props.processosAtivos.detalhe}
				/>
				<Indicador
					rotulo="CONCLUÍDOS NO MÊS"
					icone={BadgeCheck}
					valor={String(props.concluidosNoMes.valor)}
					detalhe={props.concluidosNoMes.detalhe}
				/>
				<Indicador
					rotulo="TEMPO MÉDIO DE ANÁLISE"
					icone={Timer}
					valor={props.tempoMedio.valor}
					detalhe={props.tempoMedio.detalhe}
				/>
			</div>
			<Colunas
				larguraLateral={440}
				lateral={
					<>
						<Painel titulo="Carga da equipe" subtitulo="Comparação com os outros correspondentes">
							<div className="dwhub-lista">
								{props.equipe.map(p => (
									<div key={p.id} className="dwhub-carga">
										<Avatar iniciais={p.iniciais} tamanho={34} />
										<span className="dwhub-carga-copy">
											<span className="dwhub-carga-topo">
												<strong>{p.voce ? `${p.nome} (você)` : p.nome}</strong>
												<span>
													{p.processos} {p.processos === 1 ? 'processo' : 'processos'}
												</span>
											</span>
											<span className="dwhub-carga-trilho">
												<span
													className="dwhub-carga-barra"
													data-alerta={(p.voce && props.maiorCarga) || undefined}
													style={{ '--carga': `${(p.processos / maximo) * 85}%` } as CSSProperties}
												/>
											</span>
										</span>
									</div>
								))}
							</div>
						</Painel>
						{props.maiorCarga ? (
							<p className="dwhub-aviso-carga" role="note">
								<TriangleAlert size={19} />
								Você está com a maior carga da equipe. O administrador pode redistribuir parte dos processos.
							</p>
						) : null}
					</>
				}
			>
				<Painel
					titulo="Recebimento de novos processos"
					subtitulo="Enquanto estiver pausado, a distribuição pula você"
				>
					<div className="dwhub-lista">
						<Interruptor
							titulo="Aceitar novos processos"
							detalhe="Entra na fila automática de distribuição"
							ligado={props.disponivel}
							desabilitado={props.salvando}
							aoAlternar={props.aoAlternarDisponivel}
						/>
						<Interruptor
							titulo="Avisar por e-mail a cada novo processo"
							detalhe="Além da notificação no Hub"
							ligado={props.avisarPorEmail ?? false}
							desabilitado={props.avisarPorEmail === null || props.salvando}
							aoAlternar={props.aoAlternarAvisarPorEmail}
						/>
						<Interruptor
							titulo="Receber processos fora do horário"
							detalhe="Entre 19 h e 8 h e nos fins de semana"
							ligado={props.foraDoHorario ?? false}
							desabilitado={props.foraDoHorario === null}
						/>
					</div>
				</Painel>
				<Painel titulo="Como a distribuição funciona">
					<div className="dwhub-lista">
						{REGRAS.map(r => (
							<div key={r.titulo} className="dwhub-linha-acao" data-respiro="10">
								<span className="dwhub-icone-tonal" data-tom="navy" data-tamanho="32">
									<r.icone size={16} />
								</span>
								<span className="dwhub-linha-acao-copy">
									<strong>{r.titulo}</strong>
									<span>{r.detalhe}</span>
								</span>
							</div>
						))}
					</div>
				</Painel>
			</Colunas>
			{props.erro ? (
				<p className="dwhub-erro dwhub-erro-flutuante" role="alert">
					{props.erro}
				</p>
			) : null}
		</TelaHub>
	)
}

function Interruptor(props: {
	titulo: string
	detalhe: string
	ligado: boolean
	desabilitado?: boolean
	aoAlternar?: () => void
}) {
	return (
		<label className="dwhub-interruptor-linha" data-desabilitado={props.desabilitado || undefined}>
			<span className="dwhub-linha-acao-copy">
				<strong>{props.titulo}</strong>
				<span>{props.detalhe}</span>
			</span>
			<input
				type="checkbox"
				role="switch"
				className="dwhub-interruptor"
				data-slot="interruptor"
				aria-checked={props.ligado}
				checked={props.ligado}
				disabled={props.desabilitado}
				onChange={() => props.aoAlternar?.()}
			/>
		</label>
	)
}
