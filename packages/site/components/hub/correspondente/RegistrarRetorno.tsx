import {
	Calendar,
	Check,
	CircleArrowRight,
	Hash,
	Landmark,
	Paperclip,
	Smartphone,
	UserRoundCheck,
} from 'lucide-react'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { Colunas } from '../Colunas'
import { AREAS_DO_CORRESPONDENTE } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'
import type { TipoRetorno } from './Processo'

const TIPOS: { id: TipoRetorno; rotulo: string; descricao: string; etapa: string; noApp: string }[] = [
	{
		id: 'EXIGENCIA',
		rotulo: 'Exigência',
		descricao: 'O que a Caixa exigiu',
		etapa: 'Etapa muda para Pendência',
		noApp: 'No app aparece Documentação em análise',
	},
	{
		id: 'APROVACAO',
		rotulo: 'Aprovado',
		descricao: 'O que a Caixa informou',
		etapa: 'Etapa muda para Aprovado',
		noApp: 'No app aparece Financiamento aprovado',
	},
	{
		id: 'RECUSA',
		rotulo: 'Recusado',
		descricao: 'O motivo da recusa',
		etapa: 'O processo é encerrado como Recusado',
		noApp: 'No app aparece Financiamento recusado',
	},
	{
		id: 'CONTRATO_EMITIDO',
		rotulo: 'Contrato emitido',
		descricao: 'O que a Caixa informou',
		etapa: 'Etapa muda para Contrato emitido',
		noApp: 'No app aparece Contrato',
	},
]

export interface RegistrarRetornoProps {
	iniciais: string
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	/** "Ana Paula Santos · processo 2026-0841 · em análise desde 23/08" */
	subtitulo: string
	/** Quem é avisada: a corretora da carteira. */
	corretora: string
	/** Do envio, não do retorno: só leitura (lacuna 4 da spec). */
	protocolo: string
	tipo: TipoRetorno
	/** "03/09/2026" */
	data: string
	descricao: string
	aoEscolherTipo?: (tipo: TipoRetorno) => void
	aoMudarData?: (data: string) => void
	aoDescrever?: (descricao: string) => void
	salvando?: boolean
	erro?: string
	aoRegistrar?: () => void
	aoCancelar?: () => void
}

/** C05 · Correspondente — registrar retorno da Caixa (S8M8LB). */
export function RegistrarRetorno(props: RegistrarRetornoProps) {
	const tipo = TIPOS.find(t => t.id === props.tipo) ?? (TIPOS[0] as (typeof TIPOS)[number])
	const consequencias = [
		{ icone: CircleArrowRight, titulo: tipo.etapa, detalhe: 'Visível ao corretor e ao administrador' },
		{
			icone: UserRoundCheck,
			titulo: props.tipo === 'EXIGENCIA' ? 'O corretor recebe uma tarefa' : 'O corretor é avisado',
			detalhe: `${props.corretora} é avisada por e-mail e no Hub`,
		},
		{ icone: Smartphone, titulo: 'O cliente vê só a situação', detalhe: tipo.noApp },
	]
	return (
		<TelaHub
			navbar={{
				ativa: 'financiamentos',
				areas: AREAS_DO_CORRESPONDENTE,
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				perfilRotulo: props.perfilRotulo,
				temNotificacao: true,
				acao: {
					rotulo: 'Registrar retorno',
					icone: Landmark,
					aoClicar: props.salvando ? undefined : props.aoRegistrar,
				},
			}}
		>
			<Cabecalho titulo="Registrar retorno da Caixa" subtitulo={props.subtitulo} />
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo="Consequências" subtitulo="O que o registro dispara">
							<div className="dwhub-lista">
								{consequencias.map(c => (
									<div key={c.titulo} className="dwhub-linha-acao" data-respiro="13">
										<span className="dwhub-icone-tonal" data-tom="navy" data-tamanho="32">
											<c.icone size={16} />
										</span>
										<span className="dwhub-linha-acao-copy">
											<strong>{c.titulo}</strong>
											<span>{c.detalhe}</span>
										</span>
									</div>
								))}
							</div>
						</Painel>
						<div className="dwhub-acoes-do-formulario">
							{props.erro ? (
								<p className="dwhub-erro" role="alert">
									{props.erro}
								</p>
							) : null}
							<Botao
								variante="primario"
								icone={Check}
								desabilitado={props.salvando || !props.descricao.trim()}
								aoClicar={props.aoRegistrar}
							>
								{props.salvando ? 'Registrando…' : 'Registrar retorno'}
							</Botao>
							<Botao variante="secundario" aoClicar={props.aoCancelar}>
								Cancelar
							</Botao>
						</div>
					</>
				}
			>
				<Painel
					titulo="O que a Caixa respondeu"
					subtitulo="A troca de arquivos acontece fora do Hub · aqui fica o registro"
				>
					<div className="dwhub-formulario">
						<fieldset className="dwhub-opcoes" data-direcao="linha">
							<legend>Tipo do retorno</legend>
							<div className="dwhub-opcoes-linha">
								{TIPOS.map(t => (
									<label
										key={t.id}
										className="dwhub-opcao"
										data-slot="opcao"
										data-escolhida={props.tipo === t.id || undefined}
									>
										<input
											type="radio"
											name="tipo-retorno"
											value={t.id}
											checked={props.tipo === t.id}
											onChange={() => props.aoEscolherTipo?.(t.id)}
										/>
										{t.rotulo}
									</label>
								))}
							</div>
						</fieldset>
						<div className="dwhub-formulario-linha">
							<Campo
								rotulo="Data do retorno"
								icone={Calendar}
								inputMode="numeric"
								value={props.data}
								onChange={e => props.aoMudarData?.(e.target.value)}
							/>
							<Campo rotulo="Protocolo" icone={Hash} value={props.protocolo} readOnly />
						</div>
						<AreaDeTexto
							rotulo={tipo.descricao}
							altura={96}
							value={props.descricao}
							onChange={e => props.aoDescrever?.(e.target.value)}
						/>
						{/* RegistrarRetorno não recebe arquivo (lacuna 3 da spec): o campo existe e fica desligado. */}
						<div className="dwhub-anexo" aria-disabled="true">
							<Paperclip size={18} />
							<span>Anexar o retorno recebido da Caixa (PDF)</span>
							<button
								type="button"
								className="dwhub-link"
								data-slot="link"
								disabled
								title="Ainda não disponível"
							>
								Escolher arquivo
							</button>
						</div>
					</div>
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
