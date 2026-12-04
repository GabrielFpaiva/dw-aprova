import {
	Banknote,
	BedDouble,
	Building2,
	CalendarCheck,
	Hash,
	ImagePlus,
	LoaderCircle,
	type LucideIcon,
	Map as MapaIcone,
	MapPin,
	Navigation,
	Plus,
	Ruler,
	Save,
	ShieldCheck,
	TriangleAlert,
	Wallet,
	X,
} from 'lucide-react'
import type {
	CampoDoEmpreendimento,
	ErrosDe,
	ImagemDaGaleria,
	ValoresDoEmpreendimento,
} from '@/lib/hub/cadastroDoEstoque'
import { TIPOS_DE_IMAGEM } from '@/lib/hub/cadastroDoEstoque'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { Colunas } from '../Colunas'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'
import { type Passo, Passos } from './NovoCliente'

type CampoDeLinha = Exclude<CampoDoEmpreendimento, 'descricao' | 'caracteristicas'>

const ROTULO: Record<CampoDoEmpreendimento, string> = {
	nome: 'Nome do empreendimento',
	cep: 'CEP',
	logradouro: 'Logradouro',
	numero: 'Número',
	bairro: 'Bairro',
	cidade: 'Cidade',
	uf: 'UF',
	descricao: 'Descrição',
	caracteristicas: 'Características',
	valor: 'Valor do empreendimento',
	parcelaAPartirDe: 'Parcela a partir de',
	quartos: 'Quartos',
	metragem: 'Metragem',
	entrega: 'Entrega',
}

const ICONE: Record<CampoDeLinha, LucideIcon> = {
	nome: Building2,
	cep: Navigation,
	logradouro: MapPin,
	numero: Hash,
	bairro: MapaIcone,
	cidade: MapaIcone,
	uf: MapaIcone,
	valor: Banknote,
	parcelaAPartirDe: Wallet,
	quartos: BedDouble,
	metragem: Ruler,
	entrega: CalendarCheck,
}

export type EstadoDoFormulario<C extends string> =
	| { tipo: 'formulario' }
	| { tipo: 'salvando' }
	| { tipo: 'invalido'; erros: ErrosDe<C> }

export interface FormularioDeEmpreendimentoProps {
	iniciais: string
	/** Sem `editando`, é o cadastro (tela 53 do mapa); com ele, a edição (57). */
	editando?: { nome: string }
	valores: ValoresDoEmpreendimento
	galeria: ImagemDaGaleria[]
	estado: EstadoDoFormulario<CampoDoEmpreendimento>
	/** Uma falha que não é de campo (rede, servidor, envio de imagem), embaixo dos botões. */
	erro?: string
	/** O ViaCEP está respondendo: a ajuda do CEP diz isso. */
	buscandoCep?: boolean
	/** Imagens ainda subindo para o storage; salvar espera por elas. */
	enviandoImagens?: number
	aoMudar?: (campo: CampoDoEmpreendimento, valor: string) => void
	aoEscolherImagens?: (arquivos: File[]) => void
	aoRemoverImagem?: (chave: string) => void
	aoSalvar?: () => void
	/** Cadastro que pode já ter nascido (500 depois do commit): "Criar" fica desligado até a pessoa sair. */
	salvarTravado?: boolean
	aoCancelar?: () => void
	/** Na edição, o botão da navbar abre um cadastro novo; no cadastro, fica desligado. */
	aoNovoEmpreendimento?: () => void
}

/**
 * Cadastro e edição de empreendimento. O pen não desenha esta tela: ela segue o molde da A14
 * (NovoCliente) — campos à esquerda, o que o Hub faz e os botões à direita.
 */
export function FormularioDeEmpreendimento(props: FormularioDeEmpreendimentoProps) {
	const { estado, editando } = props
	const salvando = estado.tipo === 'salvando'
	const erros: ErrosDe<CampoDoEmpreendimento> = estado.tipo === 'invalido' ? estado.erros : {}
	const enviando = props.enviandoImagens ?? 0

	const campo = (nome: CampoDeLinha, extra: { ajuda?: string; inputMode?: 'numeric' | 'decimal' } = {}) => (
		<Campo
			key={nome}
			rotulo={ROTULO[nome]}
			icone={ICONE[nome]}
			ajuda={extra.ajuda}
			erro={erros[nome]?.mensagem}
			value={props.valores[nome]}
			disabled={salvando}
			inputMode={extra.inputMode}
			maxLength={nome === 'uf' ? 2 : undefined}
			onChange={e => props.aoMudar?.(nome, e.target.value)}
		/>
	)

	const pendencias = Object.entries(erros) as [CampoDoEmpreendimento, { pendencia: string }][]
	const lateral: { titulo: string; subtitulo: string; passos: Passo[] } =
		estado.tipo === 'invalido'
			? {
					titulo: 'Corrija antes de salvar',
					subtitulo: 'Corrija para continuar',
					passos: pendencias.map(([c, e]) => ({
						titulo: ROTULO[c],
						detalhe: e.pendencia,
						selo: ['danger', 'Erro'],
					})),
				}
			: {
					titulo: 'O que o Hub faz',
					subtitulo: editando ? 'Ao salvar a edição' : 'Ao salvar este cadastro',
					passos: [
						{
							titulo: editando ? 'Mantém a publicação' : 'Nasce fora do app',
							detalhe: editando
								? 'Publicado continua publicado; oculto continua oculto'
								: // Pré-lançamento não está à venda: o corretor não vê nem negocia (decisões da supertask de 29/09, item 3).
									'Em pré-lançamento, fora do app e da venda, até você publicar na lista de imóveis',
							selo: ['info-neutro', 'Automático'],
						},
						{
							// Task 74: as fotos vão para o bucket público; o app e o site só as mostram publicado.
							titulo: 'Guarda as fotos para o app e o site',
							detalhe: 'Aparecem para os clientes só depois de você publicar',
							selo: ['info-neutro', 'Automático'],
						},
						{
							titulo: 'Registra na auditoria',
							detalhe: 'Com o seu nome e o nome do empreendimento',
							selo: ['info-neutro', 'Automático'],
						},
					],
				}

	const nota = (() => {
		if (estado.tipo === 'invalido') {
			const n = pendencias.length
			return (
				<Nota tom="danger" icone={TriangleAlert}>
					{`${n} ${n === 1 ? 'campo precisa' : 'campos precisam'} de ajuste. Nada foi salvo e o que você digitou continua aqui.`}
				</Nota>
			)
		}
		if (salvando)
			return (
				<Nota tom="info" icone={LoaderCircle}>
					Salvando o empreendimento. Não feche a tela.
				</Nota>
			)
		return (
			<Nota icone={ShieldCheck}>
				{editando
					? 'A edição entra na auditoria com o seu nome. A galeria já enviada continua, a menos que você remova.'
					: 'O cadastro entra na auditoria com o seu nome.'}
			</Nota>
		)
	})()

	const rotuloSalvar = salvando
		? 'Salvando…'
		: enviando
			? 'Enviando imagens…'
			: editando
				? 'Salvar alterações'
				: 'Criar empreendimento'

	return (
		<TelaHub
			navbar={{
				ativa: 'imoveis',
				iniciais: props.iniciais,
				acao: props.aoNovoEmpreendimento
					? {
							rotulo: 'Novo empreendimento',
							icone: Building2,
							iconeNoCelular: Plus,
							aoClicar: props.aoNovoEmpreendimento,
						}
					: {
							rotulo: 'Novo empreendimento',
							icone: Building2,
							iconeNoCelular: Plus,
							desabilitado: true,
							dica: 'Você já está no cadastro',
						},
			}}
		>
			<Cabecalho
				titulo={editando ? 'Editar empreendimento' : 'Novo empreendimento'}
				subtitulo={editando ? `${editando.nome} · Imóveis` : 'Cadastro manual · Imóveis'}
			/>
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo={lateral.titulo} subtitulo={lateral.subtitulo}>
							<Passos passos={lateral.passos} />
						</Painel>
						<div className="dwhub-acoes-do-formulario">
							{props.erro ? (
								<p className="dwhub-erro" role="alert">
									{props.erro}
								</p>
							) : null}
							<Botao
								variante="primario"
								icone={salvando || enviando ? LoaderCircle : Save}
								desabilitado={salvando || enviando > 0 || props.salvarTravado}
								dica={props.salvarTravado ? 'Confira em Imóveis antes de criar de novo.' : undefined}
								aoClicar={props.aoSalvar}
							>
								{rotuloSalvar}
							</Botao>
							<Botao variante="secundario" aoClicar={props.aoCancelar}>
								Cancelar
							</Botao>
						</div>
					</>
				}
			>
				<Painel
					titulo="Dados do empreendimento"
					subtitulo="Endereço opcional. Preencha apenas os dados disponíveis."
				>
					<form className="dwhub-formulario" noValidate onSubmit={e => e.preventDefault()}>
						{campo('nome')}
						{campo('valor', {
							inputMode: 'decimal',
							// task 93: ninguém cadastra unidade, e a simulação, o VGV e a comissão saem deste valor
							ajuda: 'De onde saem a simulação, o VGV e a comissão. Sem ele, a venda não assina.',
						})}
						{/* Duda, D-17: o atendimento do Instagram informa a parcela, nunca o valor do prédio */}
						{campo('parcelaAPartirDe', {
							inputMode: 'decimal',
							ajuda:
								'Por mês. É o valor que o atendimento do Instagram informa, sempre com "depende da sua renda e da simulação".',
						})}
						<div className="dwhub-formulario-linha">
							{campo('quartos', { ajuda: 'Como 2 ou 3 quartos' })}
							{campo('metragem', { ajuda: 'Como 45 a 52 m²' })}
						</div>
						{campo('entrega', { ajuda: 'Como Pronto para morar' })}
						<div className="dwhub-formulario-linha">
							{campo('cep', {
								inputMode: 'numeric',
								ajuda: props.buscandoCep ? 'Buscando o endereço…' : 'Preenche o endereço sozinho.',
							})}
							{campo('logradouro')}
						</div>
						<div className="dwhub-formulario-linha">
							{campo('numero')}
							{campo('bairro')}
						</div>
						<div className="dwhub-formulario-linha">
							{campo('cidade')}
							{campo('uf')}
						</div>
						<AreaDeTexto
							rotulo={ROTULO.descricao}
							altura={110}
							value={props.valores.descricao}
							disabled={salvando}
							onChange={e => props.aoMudar?.('descricao', e.target.value)}
						/>
						<AreaDeTexto
							rotulo={ROTULO.caracteristicas}
							altura={110}
							ajuda="Uma por linha: Piscina, Academia, Portaria 24 h…"
							value={props.valores.caracteristicas}
							disabled={salvando}
							onChange={e => props.aoMudar?.('caracteristicas', e.target.value)}
						/>
						{nota}
					</form>
				</Painel>
				<Painel
					titulo="Galeria"
					subtitulo={`${props.galeria.length} ${props.galeria.length === 1 ? 'imagem' : 'imagens'} · PNG ou JPG · a primeira é a capa`}
				>
					<div className="dwhub-galeria">
						{props.galeria.map((imagem, i) => (
							<figure key={imagem.chave} className="dwhub-galeria-item">
								{imagem.url ? (
									// biome-ignore lint/performance/noImgElement: URL do storage (pública ou assinada), fora do otimizador do Next
									<img src={imagem.url} alt={`Imagem ${i + 1} da galeria`} />
								) : (
									<span className="dwhub-galeria-sem-previa">Sem prévia</span>
								)}
								<button
									type="button"
									className="dwhub-galeria-remover"
									aria-label={`Remover imagem ${i + 1}`}
									disabled={salvando}
									onClick={() => props.aoRemoverImagem?.(imagem.chave)}
								>
									<X size={14} />
								</button>
							</figure>
						))}
						<label className="dwhub-galeria-adicionar" data-desabilitado={salvando || undefined}>
							<ImagePlus size={20} />
							<span>{enviando ? `Enviando ${enviando}…` : 'Adicionar imagens'}</span>
							<input
								type="file"
								accept={TIPOS_DE_IMAGEM.join(',')}
								multiple
								disabled={salvando}
								onChange={e => {
									const arquivos = [...(e.target.files ?? [])]
									e.target.value = ''
									if (arquivos.length) props.aoEscolherImagens?.(arquivos)
								}}
							/>
						</label>
					</div>
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
