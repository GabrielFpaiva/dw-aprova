import { Calendar, Check, CircleArrowRight, Hash, Landmark, Smartphone, UserRoundCheck } from 'lucide-react'
import { retornoRegistravel } from '@/lib/hub/retornoDoProcesso'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { Colunas } from '../Colunas'
import { AREAS_DO_CORRESPONDENTE } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'
import type { TipoRetorno } from './Processo'

/** A etapa final do processo: os documentos estão em conformidade ou não. Não depende de banco. */
const TIPOS: { id: TipoRetorno; rotulo: string; descricao: string; etapa: string; noApp: string }[] = [
	{
		id: 'CONFORMIDADE',
		rotulo: 'Em conformidade',
		descricao: 'Observação (opcional)',
		etapa: 'O processo termina como Em conformidade',
		noApp: 'No app aparece Em conformidade',
	},
	{
		id: 'INCONFORMIDADE',
		rotulo: 'Não está em conformidade',
		descricao: 'O que não está em conformidade',
		etapa: 'Etapa muda para Não está em conformidade',
		noApp: 'No app aparece Não está em conformidade',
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
	/**
	 * Por que a conformidade não cabe agora (a correção do corretor está aberta): a opção fica
	 * desligada e o texto aparece embaixo dela. Sem ele, as duas opções valem.
	 */
	conformidadeBloqueada?: string
	/** Só na inconformidade: a correção vai para o corretor, como pendência dele. */
	paraOCorretor: boolean
	aoEscolherParaOCorretor?: (sim: boolean) => void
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

/** C05 · Correspondente — registrar a conformidade (S8M8LB). */
export function RegistrarRetorno(props: RegistrarRetornoProps) {
	// A mesma trava nos dois "Registrar conformidade", o lateral e o da navbar (anexo B, item 34).
	const registravel = !props.salvando && retornoRegistravel(props.tipo, props.descricao)
	const tipo = TIPOS.find(t => t.id === props.tipo) ?? (TIPOS[0] as (typeof TIPOS)[number])
	const consequencias = [
		{ icone: CircleArrowRight, titulo: tipo.etapa, detalhe: 'Visível ao corretor e ao Dono' },
		{
			icone: UserRoundCheck,
			titulo:
				props.tipo === 'CONFORMIDADE'
					? 'O corretor é avisado'
					: props.paraOCorretor
						? 'O corretor recebe uma tarefa'
						: 'Você corrige e reenvia',
			detalhe:
				props.tipo === 'INCONFORMIDADE' && !props.paraOCorretor
					? 'O corretor não é avisado'
					: `${props.corretora} é avisada por e-mail e no Hub`,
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
				acao:
					registravel && props.aoRegistrar
						? { rotulo: 'Registrar conformidade', icone: Landmark, aoClicar: props.aoRegistrar }
						: { rotulo: 'Registrar conformidade', icone: Landmark, desabilitado: true },
			}}
		>
			<Cabecalho titulo="Registrar conformidade" subtitulo={props.subtitulo} />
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
								desabilitado={!registravel}
								aoClicar={props.aoRegistrar}
							>
								{props.salvando ? 'Registrando…' : 'Registrar conformidade'}
							</Botao>
							<Botao variante="secundario" aoClicar={props.aoCancelar}>
								Cancelar
							</Botao>
						</div>
					</>
				}
			>
				<Painel
					titulo="Os documentos estão em conformidade?"
					subtitulo="A troca de arquivos acontece fora do Hub · aqui fica o registro"
				>
					<div className="dwhub-formulario">
						<fieldset className="dwhub-opcoes" data-direcao="linha">
							<legend>Conformidade</legend>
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
											disabled={t.id === 'CONFORMIDADE' && Boolean(props.conformidadeBloqueada)}
											onChange={() => props.aoEscolherTipo?.(t.id)}
										/>
										{t.rotulo}
									</label>
								))}
							</div>
							{props.conformidadeBloqueada ? (
								<p className="dwhub-vazio">{props.conformidadeBloqueada}</p>
							) : null}
						</fieldset>
						{props.tipo === 'INCONFORMIDADE' ? (
							<label
								className="dwhub-opcao"
								data-slot="opcao"
								data-escolhida={props.paraOCorretor || undefined}
							>
								<input
									type="checkbox"
									checked={props.paraOCorretor}
									onChange={e => props.aoEscolherParaOCorretor?.(e.target.checked)}
								/>
								A correção é do corretor (vira pendência dele)
							</label>
						) : null}
						<div className="dwhub-formulario-linha">
							<Campo
								rotulo="Data"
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
					</div>
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
