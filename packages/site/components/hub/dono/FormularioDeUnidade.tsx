import {
	Banknote,
	BedDouble,
	Blocks,
	DoorOpen,
	Layers,
	LayoutGrid,
	LoaderCircle,
	type LucideIcon,
	Plus,
	Ruler,
	Save,
	ShieldCheck,
	TriangleAlert,
} from 'lucide-react'
import type { CampoDaUnidade, ErrosDe, ValoresDaUnidade } from '@/lib/hub/cadastroDoEstoque'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { Colunas } from '../Colunas'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'
import type { EstadoDoFormulario } from './FormularioDeEmpreendimento'
import { type Passo, Passos } from './NovoCliente'

const ROTULO: Record<CampoDaUnidade, string> = {
	bloco: 'Bloco ou torre',
	numero: 'Número',
	andar: 'Andar',
	planta: 'Planta',
	quartos: 'Quartos',
	metragem: 'Metragem (m²)',
	valor: 'Valor (R$)',
}

const ICONE: Record<CampoDaUnidade, LucideIcon> = {
	bloco: Blocks,
	numero: DoorOpen,
	andar: Layers,
	planta: LayoutGrid,
	quartos: BedDouble,
	metragem: Ruler,
	valor: Banknote,
}

const AJUDA: Partial<Record<CampoDaUnidade, string>> = {
	andar: 'Térreo é 0; subsolo, negativo.',
	metragem: 'Até duas casas: 78 ou 78,50.',
	valor: 'Até dois centavos: 342.000 ou 342.000,50.',
}

export interface FormularioDeUnidadeProps {
	iniciais: string
	empreendimento: { nome: string }
	/** Sem `editando`, é o cadastro (tela 59 do mapa); com ele, a edição da unidade. */
	editando?: { nome: string }
	valores: ValoresDaUnidade
	estado: EstadoDoFormulario<CampoDaUnidade>
	/**
	 * A unidade está numa negociação: o valor dela é o valor da negociação, e o `EditarUnidade`
	 * aceita a troca. O aviso fica acima dos campos enquanto a tela está aberta.
	 */
	avisoDeNegociacao?: string
	erro?: string
	aoMudar?: (campo: CampoDaUnidade, valor: string) => void
	aoSalvar?: () => void
	aoCancelar?: () => void
	/** Na edição, o botão da navbar abre o cadastro de outra unidade; no cadastro, fica desligado. */
	aoNovaUnidade?: () => void
}

/** Cadastro e edição de unidade. Sem nó no pen: segue o molde da A14, como o do empreendimento. */
export function FormularioDeUnidade(props: FormularioDeUnidadeProps) {
	const { estado, editando } = props
	const salvando = estado.tipo === 'salvando'
	const erros: ErrosDe<CampoDaUnidade> = estado.tipo === 'invalido' ? estado.erros : {}

	const campo = (nome: CampoDaUnidade) => (
		<Campo
			key={nome}
			rotulo={ROTULO[nome]}
			icone={ICONE[nome]}
			ajuda={AJUDA[nome]}
			erro={erros[nome]?.mensagem}
			value={props.valores[nome]}
			disabled={salvando}
			inputMode={
				nome === 'andar' || nome === 'quartos'
					? 'numeric'
					: nome === 'metragem' || nome === 'valor'
						? 'decimal'
						: undefined
			}
			onChange={e => props.aoMudar?.(nome, e.target.value)}
		/>
	)

	const pendencias = Object.entries(erros) as [CampoDaUnidade, { pendencia: string }][]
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
							titulo: 'Confere bloco e número',
							detalhe: 'Não deixa duas unidades iguais no mesmo empreendimento',
							selo: ['info-neutro', 'Automático'],
						},
						{
							titulo: editando ? 'Mantém a situação' : 'Entra disponível',
							detalhe: editando
								? 'Disponível, em negociação ou bloqueada: a edição não muda'
								: 'Já conta nas abas e aparece para o corretor',
							selo: ['info-neutro', 'Automático'],
						},
						{
							titulo: 'Registra na auditoria',
							detalhe: 'Com o seu nome, o bloco e o número',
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
					Salvando a unidade. Não feche a tela.
				</Nota>
			)
		return (
			<Nota icone={ShieldCheck}>
				{editando
					? 'A edição entra na auditoria com o seu nome.'
					: 'O cadastro entra na auditoria com o seu nome.'}
			</Nota>
		)
	})()

	return (
		<TelaHub
			navbar={{
				ativa: 'imoveis',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: props.aoNovaUnidade
					? { rotulo: 'Nova unidade', icone: Plus, aoClicar: props.aoNovaUnidade }
					: { rotulo: 'Nova unidade', icone: Plus, desabilitado: true, dica: 'Você já está no cadastro' },
			}}
		>
			<Cabecalho
				titulo={editando ? `Editar unidade ${editando.nome}` : 'Nova unidade'}
				subtitulo={`${props.empreendimento.nome} · estoque individual`}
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
								icone={salvando ? LoaderCircle : Save}
								desabilitado={salvando}
								aoClicar={props.aoSalvar}
							>
								{salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar unidade'}
							</Botao>
							<Botao variante="secundario" aoClicar={props.aoCancelar}>
								Cancelar
							</Botao>
						</div>
					</>
				}
			>
				<Painel titulo="Dados da unidade" subtitulo="Todos os campos são obrigatórios">
					<form
						className="dwhub-formulario"
						noValidate
						onSubmit={e => e.preventDefault()}
						onKeyDown={e => {
							if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !salvando) {
								e.preventDefault()
								props.aoSalvar?.()
							}
						}}
					>
						{props.avisoDeNegociacao ? (
							<Nota tom="warn" icone={TriangleAlert}>
								{props.avisoDeNegociacao}
							</Nota>
						) : null}
						<div className="dwhub-formulario-linha">
							{campo('bloco')}
							{campo('numero')}
						</div>
						<div className="dwhub-formulario-linha">
							{campo('andar')}
							{campo('planta')}
						</div>
						<div className="dwhub-formulario-linha">
							{campo('quartos')}
							{campo('metragem')}
						</div>
						{campo('valor')}
						{nota}
					</form>
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
