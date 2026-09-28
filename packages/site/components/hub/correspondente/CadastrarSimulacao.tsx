import {
	Building2,
	Calendar,
	CalendarRange,
	Check,
	CircleHelp,
	Eye,
	FileText,
	Gift,
	HandCoins,
	Landmark,
	type LucideIcon,
	MapPin,
	Percent,
	Plus,
	Receipt,
	ShieldCheck,
	Trash2,
	Upload,
	User,
	Wallet,
} from 'lucide-react'
import {
	CAMPOS_DA_SIMULACAO,
	type CampoDaSimulacao,
	entregarArquivo,
	type FormularioDaSimulacao,
	PERGUNTAS_DA_SIMULACAO,
	type PerguntaDaSimulacao,
	type ProponenteDoFormulario,
	type SecaoDaSimulacao,
} from '@/lib/hub/simulacao'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Colunas } from '../Colunas'
import { AREAS_DO_CORRESPONDENTE } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'
import { type SimulacaoNaLista, Simulacoes } from './Simulacoes'

export type { CampoDaSimulacao } from '@/lib/hub/simulacao'

export type AbaDaSimulacao = 'ANEXO' | 'DADOS'

/** O anexo do PDF da Caixa: os passos 1 a 3 (subir, ler) e o que a leitura achou. */
export type EstadoDoAnexo =
	| { fase: 'vazio' }
	| { fase: 'lendo'; arquivo: string }
	| { fase: 'lido'; arquivo: string; lidos: number; total: number; faltaram: string[] }
	| { fase: 'erro'; arquivo: string; mensagem: string }

const ICONE: Record<CampoDaSimulacao, LucideIcon> = {
	valorAvaliacao: Building2,
	valorUnidade: Building2,
	valorFinanciado: Landmark,
	entrada: HandCoins,
	subsidio: Gift,
	cotaMaximaPct: Percent,
	comprometimentoRendaPct: Percent,
	prazoMeses: CalendarRange,
	prazoMaximoMeses: CalendarRange,
	carenciaMeses: CalendarRange,
	sistemaAmortizacao: FileText,
	seguradora: ShieldCheck,
	tipoPagamento: Receipt,
	parcelaEstimada: Receipt,
	jurosNominais: Percent,
	jurosEfetivos: Percent,
	descontoJurosPct: Percent,
	tipoPessoa: User,
	tipoFinanciamento: FileText,
	cidade: MapPin,
	itemProduto: FileText,
	rendaConsiderada: Wallet,
	prazoConstrucaoMeses: CalendarRange,
	dataSimulacao: Calendar,
}

const DINHEIRO_OU_NUMERO = new Set(['dinheiro', 'percentual', 'meses'])

export interface CadastrarSimulacaoProps {
	iniciais: string
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704 · processo 2026-0841" */
	subtitulo: string
	aba: AbaDaSimulacao
	aoTrocarAba?: (aba: AbaDaSimulacao) => void
	anexo: EstadoDoAnexo
	/** O limite da G05, em MB: "PDF · até N MB". */
	limiteMb: number
	aoEscolherArquivo?: (arquivo: File) => void
	/** O texto de cada campo como a pessoa vê ("R$ 342.000", "360"). */
	formulario: FormularioDaSimulacao
	/** Os campos que vieram do PDF, com a marca "do PDF". */
	doPdf: ReadonlySet<string>
	/** O erro de cada campo, pela chave da API (`'proponentes.1.renda'`). */
	erros: Readonly<Record<string, string>>
	aoMudar?: (campo: CampoDaSimulacao, valor: string) => void
	aoMudarProponente?: (indice: number, campo: keyof ProponenteDoFormulario, valor: string) => void
	aoAdicionarProponente?: () => void
	aoRemoverProponente?: (indice: number) => void
	aoResponder?: (pergunta: PerguntaDaSimulacao, resposta: boolean | null) => void
	anteriores: SimulacaoNaLista[]
	salvando?: boolean
	erro?: string
	aoSalvar?: () => void
	aoCancelar?: () => void
}

const ABAS: { id: AbaDaSimulacao; rotulo: string }[] = [
	{ id: 'ANEXO', rotulo: 'Anexar PDF da simulação' },
	{ id: 'DADOS', rotulo: 'Dados da simulação' },
]

/**
 * C04 · Correspondente — cadastrar simulação (YjEGi), com o PDF da Caixa (spec da simulação por
 * PDF, §6). A aba "Anexar PDF da Caixa" é a porta de entrada: sobe o arquivo, a API lê os campos e
 * a aba "Dados da simulação" vem preenchida para conferir. Um "Salvar simulação" só, fora das abas.
 */
export function CadastrarSimulacao(props: CadastrarSimulacaoProps) {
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
					props.salvando || !props.aoSalvar
						? { rotulo: 'Salvar simulação', icone: Check, desabilitado: true }
						: { rotulo: 'Salvar simulação', icone: Check, aoClicar: props.aoSalvar },
			}}
		>
			<Cabecalho titulo="Cadastrar simulação" subtitulo={props.subtitulo} />
			<Abas abas={ABAS} ativa={props.aba} aoTrocar={id => props.aoTrocarAba?.(id as AbaDaSimulacao)} />
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo="Simulações anteriores" subtitulo="Histórico do processo">
							<Simulacoes simulacoes={props.anteriores} />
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
								desabilitado={props.salvando}
								aoClicar={props.aoSalvar}
							>
								{props.salvando ? 'Salvando…' : 'Salvar simulação'}
							</Botao>
							<Botao variante="secundario" aoClicar={props.aoCancelar}>
								Cancelar
							</Botao>
						</div>
					</>
				}
			>
				{props.aba === 'ANEXO' ? <Anexo {...props} /> : <Dados {...props} />}
			</Colunas>
		</TelaHub>
	)
}

function Anexo(props: CadastrarSimulacaoProps) {
	const { anexo } = props
	return (
		<Painel titulo="Anexar PDF da simulação" subtitulo="O PDF que o simulador gerou">
			<div className="dwhub-anexo-novo">
				<label className="dwhub-area-envio" data-slot="area-envio">
					<input
						type="file"
						accept=".pdf,application/pdf"
						disabled={anexo.fase === 'lendo'}
						onChange={e => entregarArquivo(e.target, props.aoEscolherArquivo)}
					/>
					<Upload size={26} />
					<span>{anexo.fase === 'vazio' ? 'Arraste o PDF ou clique para escolher' : anexo.arquivo}</span>
					<small>PDF · até {props.limiteMb} MB</small>
				</label>
				{anexo.fase === 'lendo' ? (
					<p className="dwhub-nota" role="status">
						<FileText size={18} />
						Lendo o PDF…
					</p>
				) : null}
				{anexo.fase === 'lido' ? (
					<p className="dwhub-nota" role="status">
						<Check size={18} />
						Lido: {anexo.lidos} de {anexo.total} campos.
						{anexo.faltaram.length ? ` Complete na aba de dados: ${anexo.faltaram.join(', ')}.` : ''}
					</p>
				) : null}
				{anexo.fase === 'erro' ? (
					<p className="dwhub-nota" data-tom="danger" role="alert">
						<CircleHelp size={18} />
						{anexo.mensagem}
					</p>
				) : null}
				<p className="dwhub-nota">
					<Eye size={18} />O cliente da simulação é o deste processo. O PDF do simulador não traz nome nem
					CPF.
				</p>
			</div>
		</Painel>
	)
}

function Secao({ secao, ...props }: CadastrarSimulacaoProps & { secao: SecaoDaSimulacao }) {
	const campos = CAMPOS_DA_SIMULACAO.filter(c => c.secao === secao)
	const linhas: (typeof campos)[number][][] = []
	for (let i = 0; i < campos.length; i += 2) linhas.push(campos.slice(i, i + 2))
	return (
		<div className="dwhub-formulario">
			{linhas.map(linha => (
				<div key={linha[0]?.campo} className="dwhub-formulario-linha">
					{linha.map(c => (
						<Campo
							key={c.campo}
							rotulo={c.rotulo}
							icone={ICONE[c.campo]}
							inputMode={DINHEIRO_OU_NUMERO.has(c.formato) ? 'decimal' : undefined}
							value={props.formulario[c.campo]}
							ajuda={props.doPdf.has(c.campo) ? 'do PDF' : undefined}
							erro={props.erros[c.campo]}
							onChange={e => props.aoMudar?.(c.campo, e.target.value)}
						/>
					))}
				</div>
			))}
		</div>
	)
}

function Dados(props: CadastrarSimulacaoProps) {
	const doPdf = (chave: string) => (props.doPdf.has(chave) ? 'do PDF' : undefined)
	return (
		<>
			<Painel titulo="Resultado da simulação" subtitulo="Valores conforme o simulador do banco">
				<Secao {...props} secao="RESULTADO" />
			</Painel>
			<Painel titulo="Proponentes" subtitulo="Nascimento, renda e participação de cada um">
				<div className="dwhub-formulario">
					{props.erros.proponentes ? (
						<p className="dwhub-erro" role="alert">
							{props.erros.proponentes}
						</p>
					) : null}
					{props.formulario.proponentes.map((p, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a ordem é a identidade do proponente, como na API
						<div key={i} className="dwhub-formulario-linha">
							<Campo
								rotulo={`Nascimento · proponente ${i + 1}`}
								icone={Calendar}
								value={p.nascimento}
								ajuda={doPdf('proponentes')}
								erro={props.erros[`proponentes.${i}.nascimento`]}
								onChange={e => props.aoMudarProponente?.(i, 'nascimento', e.target.value)}
							/>
							<Campo
								rotulo="Renda"
								icone={Wallet}
								inputMode="decimal"
								value={p.renda}
								erro={props.erros[`proponentes.${i}.renda`]}
								onChange={e => props.aoMudarProponente?.(i, 'renda', e.target.value)}
							/>
							<Campo
								rotulo="Participação (%)"
								icone={Percent}
								inputMode="decimal"
								value={p.participacao}
								erro={props.erros[`proponentes.${i}.participacaoPct`]}
								onChange={e => props.aoMudarProponente?.(i, 'participacao', e.target.value)}
							/>
							{props.formulario.proponentes.length > 1 ? (
								<Botao
									variante="secundario"
									icone={Trash2}
									compacto
									aoClicar={() => props.aoRemoverProponente?.(i)}
								>
									Remover comprador
								</Botao>
							) : null}
						</div>
					))}
					<Botao variante="secundario" icone={Plus} aoClicar={props.aoAdicionarProponente}>
						Adicionar proponente
					</Botao>
				</div>
			</Painel>
			<Painel titulo="Dados da operação" subtitulo="O bloco de baixo do PDF">
				<Secao {...props} secao="OPERACAO" />
				<div className="dwhub-formulario">
					{PERGUNTAS_DA_SIMULACAO.map(({ pergunta, rotulo }) => {
						const resposta = props.formulario.perguntas[pergunta]
						const chave = `perguntas.${pergunta}`
						return (
							<div key={pergunta}>
								<CampoDeEscolha
									rotulo={rotulo}
									icone={CircleHelp}
									vazio="Escolha"
									opcoes={[
										{ valor: 'sim', rotulo: 'Sim' },
										{ valor: 'nao', rotulo: 'Não' },
									]}
									value={resposta === null ? '' : resposta ? 'sim' : 'nao'}
									ajuda={doPdf(chave)}
									erro={props.erros[chave]}
									onChange={e =>
										props.aoResponder?.(pergunta, e.target.value === '' ? null : e.target.value === 'sim')
									}
								/>
							</div>
						)
					})}
					<p className="dwhub-nota">
						<Eye size={18} />
						No app, o cliente vê só situação, valor da unidade, entrada, parcela estimada e a data da última
						atualização.
					</p>
				</div>
			</Painel>
		</>
	)
}
