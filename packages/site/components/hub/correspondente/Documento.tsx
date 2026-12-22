'use client'

import { Check, Download, RotateCcw, ShieldAlert, Stamp } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef } from 'react'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Colunas } from '../Colunas'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'
import { ListaDados } from '../ListaDados'
import { AREAS_DO_CORRESPONDENTE, AREAS_DO_GERENTE } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'
import { type ArquivoNaTela, Visualizador } from '../Visualizador'

/** `FinalidadeDownload` da API: as três opções da C07. `OUTRO` obriga a descrever. */
export type Finalidade = 'ENVIAR_CAIXA' | 'ANEXAR_EXIGENCIA' | 'OUTRO'

const FINALIDADES: { id: Finalidade; rotulo: string }[] = [
	{ id: 'ENVIAR_CAIXA', rotulo: 'Enviar ao banco' },
	{ id: 'ANEXAR_EXIGENCIA', rotulo: 'Anexar a correção' },
	{ id: 'OUTRO', rotulo: 'Outro motivo (descrever)' },
]

export interface DocumentoProps {
	iniciais: string
	/** A gerente revê o documento do processo sem correspondente (revisão da #441): o menu dela, como na C02. */
	daGerente?: boolean
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	/** "Comprovante de residência" */
	titulo: string
	/** "Ana Paula Santos · anexado por Marina Souza em 20/08 · 1,4 MB" */
	subtitulo: string
	nomeArquivo: string
	dados: { rotulo: string; valor: string }[]
	/** Só documento aguardando revisão admite decisão; aprovado ou devolvido só se baixa. */
	podeDecidir: boolean
	motivo: string
	aoMudarMotivo?: (motivo: string) => void
	aoAprovar?: () => void
	aoSolicitarCorrecao?: () => void
	aoBaixar?: () => void
	/** Enquanto uma ação está no ar, os botões ficam desligados. */
	ocupado?: boolean
	/** A decisão em andamento: o botão dela gira. */
	decidindo?: 'aprovar' | 'devolver' | null
	/** C07: o diálogo de download, por cima da C03. */
	download?: DialogoDownloadProps
	arquivo?: ArquivoNaTela
}

/**
 * C03 · Correspondente — documento em revisão (RB0YL); com `download`, a C07 (EZdkb). O pen põe um segundo
 * "Aprovar documento" na navbar; ele saiu na task 86 (reunião de 08/10), e a régua acusa essa diferença.
 */
export function Documento(props: DocumentoProps) {
	return (
		<TelaHub
			navbar={{
				ativa: props.daGerente ? 'clientes' : 'financiamentos',
				areas: props.daGerente ? AREAS_DO_GERENTE : AREAS_DO_CORRESPONDENTE,
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				perfilRotulo: props.perfilRotulo,
				// sem ação na navbar: o "Aprovar documento" fica só no painel Decisão (task 86, reunião de 08/10)
			}}
		>
			<Cabecalho titulo={props.titulo} subtitulo={props.subtitulo} />
			<Colunas
				lateral={
					<>
						<Painel titulo="Decisão" subtitulo="O corretor é avisado na hora">
							<div className="dwhub-decisao-documento">
								<Botao
									variante="primario"
									icone={Check}
									desabilitado={!props.podeDecidir || props.ocupado}
									carregando={props.decidindo === 'aprovar'}
									dica={props.podeDecidir ? undefined : 'Este documento já foi revisado'}
									aoClicar={props.aoAprovar}
								>
									Aprovar documento
								</Botao>
								<Botao
									variante="secundario"
									icone={RotateCcw}
									desabilitado={!props.podeDecidir || props.ocupado || !props.motivo.trim()}
									carregando={props.decidindo === 'devolver'}
									aoClicar={props.aoSolicitarCorrecao}
								>
									Solicitar correção
								</Botao>
								<AreaDeTexto
									rotulo="Motivo da correção (vira tarefa para o corretor)"
									altura={92}
									value={props.motivo}
									disabled={!props.podeDecidir}
									onChange={e => props.aoMudarMotivo?.(e.target.value)}
								/>
							</div>
						</Painel>
						<Painel titulo="Sobre o arquivo">
							<ListaDados dados={props.dados} peso={600} rotuloFixo />
						</Painel>
					</>
				}
			>
				<Visualizador
					nomeArquivo={props.nomeArquivo}
					arquivo={props.arquivo}
					baixar={{ aoBaixar: props.aoBaixar, ocupado: props.ocupado }}
				/>
			</Colunas>
			<AnimatePresence>{props.download ? <DialogoDownload {...props.download} /> : null}</AnimatePresence>
		</TelaHub>
	)
}

export interface DialogoDownloadProps {
	/** "comprovante-residencia.pdf · Ana Paula Santos" */
	arquivo: string
	finalidade: Finalidade
	descricao: string
	/** Como a marca sai no PDF, com o nome de quem baixa. */
	exemploDaMarca: string
	baixando?: boolean
	aoEscolher?: (finalidade: Finalidade) => void
	aoDescrever?: (descricao: string) => void
	aoCancelar?: () => void
	aoBaixar?: () => void
}

/** C07 · Diálogo (rH3fM): a finalidade declarada vai para a auditoria junto com o download. */
function DialogoDownload(props: DialogoDownloadProps) {
	const faltaDescricao = props.finalidade === 'OUTRO' && !props.descricao.trim()
	const cartao = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	// task 46: Esc é o "Cancelar", menos com o download em andamento
	useFocoDoDialogo(cartao, { aoCancelar: props.aoCancelar, bloqueado: props.baixando })
	return (
		<FundoDoDialogo>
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
					<span className="dwhub-dialogo-icone">
						<Download size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>Baixar documento</h2>
						<p id={ids.subtitulo}>{props.arquivo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo">
					<p className="dwhub-dialogo-texto">
						O arquivo sai do Hub quando você baixa. Diga para quê, porque o registro fica com o seu nome.
					</p>
					<fieldset className="dwhub-opcoes">
						<legend>Para que você vai usar</legend>
						{FINALIDADES.map(f => (
							<label
								key={f.id}
								className="dwhub-opcao"
								data-slot="opcao"
								data-escolhida={props.finalidade === f.id || undefined}
							>
								<input
									type="radio"
									name="finalidade"
									value={f.id}
									checked={props.finalidade === f.id}
									onChange={() => props.aoEscolher?.(f.id)}
								/>
								<span className="dwhub-opcao-marca">
									{props.finalidade === f.id ? <Check size={11} strokeWidth={3} /> : null}
								</span>
								{f.rotulo}
							</label>
						))}
						<div className="dwhub-opcao-descricao">
							<AreaDeTexto
								rotulo="Descreva a finalidade (obrigatório)"
								altura={72}
								placeholder="O que você vai fazer com o arquivo — este texto vai para a auditoria."
								value={props.descricao}
								onChange={e => props.aoDescrever?.(e.target.value)}
							/>
						</div>
					</fieldset>
					<div className="dwhub-dialogo-marca">
						<strong>
							<Stamp size={18} />O PDF sai marcado
						</strong>
						<p>{props.exemploDaMarca}</p>
					</div>
					<p className="dwhub-dialogo-aviso">
						<ShieldAlert size={18} />
						Apague o arquivo do seu computador depois de enviar ao banco.
					</p>
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" aoClicar={props.aoCancelar}>
						Cancelar
					</Botao>
					<Botao
						variante="primario"
						icone={Download}
						desabilitado={faltaDescricao || props.baixando}
						aoClicar={props.aoBaixar}
					>
						{props.baixando ? 'Baixando…' : 'Baixar e registrar'}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}
