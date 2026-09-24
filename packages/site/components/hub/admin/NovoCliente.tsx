import {
	ArrowRight,
	CircleCheckBig,
	IdCard,
	LoaderCircle,
	type LucideIcon,
	Mail,
	Phone,
	ShieldCheck,
	TriangleAlert,
	User,
	UserPlus,
	UserRoundCheck,
	UserX,
} from 'lucide-react'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Colunas } from '../Colunas'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'

/** Os campos do cadastro manual, na ordem do pen, com os nomes do `POST /clientes`. */
export type CampoDoCliente = 'nome' | 'cpf' | 'telefone' | 'email' | 'corretorId'

export const ROTULO_DO_CAMPO: Record<CampoDoCliente, string> = {
	nome: 'Nome completo',
	cpf: 'CPF',
	telefone: 'Telefone',
	email: 'E-mail',
	corretorId: 'Corretor responsável',
}

/** Um campo errado: a mensagem embaixo do campo e o resumo na lista de Pendências (A14.2). */
export interface ErroDoCampo {
	/** "CPF incompleto. Confira os 11 dígitos." */
	mensagem: string
	/** "Faltou um dígito" */
	pendencia: string
}

/** O cliente que já tem o CPF (A14.1 · Cliente já cadastrado). */
export interface ClienteExistente {
	nome: string
	/** "312.884.705-19 · carteira de Marina Souza" */
	detalhe: string
	/** "04/03/2026" */
	cadastradoEm: string
	/** "1 negociação ativa · 2 interesses" */
	resumo: string
	/** "Em negociação" */
	etapa: string
}

export type EstadoDoCadastro =
	| { tipo: 'formulario' }
	| { tipo: 'criando' }
	| { tipo: 'invalido'; erros: Partial<Record<CampoDoCliente, ErroDoCampo>> }
	| { tipo: 'cpf-existente'; existente: ClienteExistente }
	| { tipo: 'criado'; leadAberto?: boolean }

export interface NovoClienteProps {
	iniciais: string
	perfilHref?: string
	valores: Record<CampoDoCliente, string>
	corretores: { valor: string; rotulo: string }[]
	estado: EstadoDoCadastro
	/** Uma falha que não é de campo (rede, servidor), embaixo dos botões. */
	erro?: string
	aoMudar?: (campo: CampoDoCliente, valor: string) => void
	aoCriar?: () => void
	aoCancelar?: () => void
	aoAbrirExistente?: () => void
	aoVoltar?: () => void
	aoAbrirLead?: () => void
	aoRegistrarInteresse?: () => void
	aoAbrirCliente?: () => void
	aoCadastrarOutro?: () => void
}

const QUANTOS = ['Nenhum', 'Um', 'Dois', 'Três', 'Quatro', 'Cinco']

/** Uma linha da coluna da direita: título, detalhe e o selo (A14 · Itens). Com ação, vira botão. */
interface Passo {
	titulo: string
	detalhe: string
	selo: [TomSelo, string]
	aoClicar?: () => void
}

function Passos({ passos }: { passos: Passo[] }) {
	return (
		<div className="dwhub-lista">
			{passos.map(p => {
				const conteudo = (
					<>
						<span className="dwhub-linha-acao-copy">
							<strong>{p.titulo}</strong>
							<span>{p.detalhe}</span>
						</span>
						<Selo tom={p.selo[0]}>{p.selo[1]}</Selo>
					</>
				)
				return p.aoClicar ? (
					<button
						key={p.titulo}
						type="button"
						className="dwhub-linha-acao"
						data-slot="linha-acao"
						data-respiro="13"
						onClick={p.aoClicar}
					>
						{conteudo}
					</button>
				) : (
					<div key={p.titulo} className="dwhub-linha-acao" data-respiro="13">
						{conteudo}
					</div>
				)
			})}
		</div>
	)
}

const ICONE_DO_CAMPO: Record<Exclude<CampoDoCliente, 'corretorId'>, LucideIcon> = {
	nome: User,
	cpf: IdCard,
	telefone: Phone,
	email: Mail,
}

const AJUDA: Partial<Record<CampoDoCliente, string>> = {
	cpf: 'Conferido contra a base antes de salvar.',
	corretorId: 'Define de quem é a carteira. Dá para trocar depois.',
}

/** A14 · Admin — criar novo cliente (CBEL2), com os estados A14.1 a A14.4. */
export function NovoCliente(props: NovoClienteProps) {
	const { estado } = props
	const criando = estado.tipo === 'criando'
	const criado = estado.tipo === 'criado'
	const erros = estado.tipo === 'invalido' ? estado.erros : {}
	const corretor = props.corretores.find(c => c.valor === props.valores.corretorId)?.rotulo ?? ''

	const erroDoCampo = (campo: CampoDoCliente): string | undefined => {
		if (estado.tipo === 'cpf-existente' && campo === 'cpf') return 'Esse CPF já tem cadastro no Hub.'
		return erros[campo]?.mensagem
	}

	const campo = (nome: Exclude<CampoDoCliente, 'corretorId'>) => (
		<Campo
			key={nome}
			rotulo={ROTULO_DO_CAMPO[nome]}
			icone={ICONE_DO_CAMPO[nome]}
			// Depois de criado, "conferido contra a base" já não é promessa: o pen tira a ajuda do CPF.
			ajuda={criado ? undefined : AJUDA[nome]}
			erro={erroDoCampo(nome)}
			value={props.valores[nome]}
			disabled={criando}
			readOnly={criado}
			inputMode={nome === 'cpf' || nome === 'telefone' ? 'numeric' : nome === 'email' ? 'email' : undefined}
			autoComplete={
				nome === 'nome' ? 'name' : nome === 'email' ? 'email' : nome === 'telefone' ? 'tel' : 'off'
			}
			onChange={e => props.aoMudar?.(nome, e.target.value)}
		/>
	)

	const nota = (() => {
		switch (estado.tipo) {
			case 'cpf-existente':
				return (
					<Nota tom="danger" icone={UserX}>
						O Hub não cria um segundo cadastro para o mesmo CPF. Abra o cliente que já existe.
					</Nota>
				)
			case 'invalido': {
				const n = Object.keys(estado.erros).length
				const quantos = QUANTOS[n] ?? String(n)
				return (
					<Nota tom="danger" icone={TriangleAlert}>
						{`${quantos} ${n === 1 ? 'campo precisa' : 'campos precisam'} de ajuste. Nada foi salvo e o que você digitou continua aqui.`}
					</Nota>
				)
			}
			case 'criado':
				return (
					<Nota tom="green" icone={CircleCheckBig}>
						{`Cliente criado e já na carteira de ${corretor}. O cadastro foi registrado na auditoria com o seu nome.`}
					</Nota>
				)
			case 'criando':
				return (
					<Nota tom="info" icone={LoaderCircle}>
						Criando o cadastro e conferindo o CPF. Não feche a tela — leva alguns segundos.
					</Nota>
				)
			default:
				return (
					<Nota icone={ShieldCheck}>
						O cadastro entra na auditoria com o seu nome. O cliente só aparece no app depois que tiver uma
						negociação.
					</Nota>
				)
		}
	})()

	const lateral = (() => {
		switch (estado.tipo) {
			case 'cpf-existente': {
				const e = estado.existente
				return {
					titulo: 'Cliente já cadastrado',
					subtitulo: 'Encontrado pelo CPF',
					passos: [
						{ titulo: e.nome, detalhe: e.detalhe, selo: ['green', 'Ativo'] },
						{ titulo: `Cadastrado em ${e.cadastradoEm}`, detalhe: e.resumo, selo: ['info', e.etapa] },
					] satisfies Passo[],
					botoes: [
						{ rotulo: 'Abrir cliente', icone: ArrowRight, aoClicar: props.aoAbrirExistente },
						{ rotulo: 'Voltar ao formulário', aoClicar: props.aoVoltar },
					],
				}
			}
			case 'invalido':
				return {
					titulo: 'Pendências',
					subtitulo: 'Corrija para continuar',
					passos: (Object.entries(estado.erros) as [CampoDoCliente, ErroDoCampo][]).map(([c, e]) => ({
						titulo: ROTULO_DO_CAMPO[c],
						detalhe: e.pendencia,
						selo: ['danger', 'Erro'] as [TomSelo, string],
					})),
					botoes: [
						{ rotulo: 'Criar cliente', icone: UserPlus, aoClicar: props.aoCriar },
						{ rotulo: 'Cancelar', aoClicar: props.aoCancelar },
					],
				}
			case 'criado':
				return {
					titulo: 'Próximos passos',
					subtitulo: 'O que dá para fazer agora',
					passos: [
						{
							titulo: 'Abrir um lead',
							detalhe: 'Para acompanhar no funil comercial',
							selo: estado.leadAberto ? ['green', 'Aberto'] : ['green', 'Sugerido'],
							aoClicar: estado.leadAberto ? undefined : props.aoAbrirLead,
						},
						{
							titulo: 'Registrar um interesse',
							detalhe: 'Quando o cliente já tem unidade em vista',
							selo: ['neutro', 'Opcional'],
							aoClicar: props.aoRegistrarInteresse,
						},
					] satisfies Passo[],
					botoes: [
						{ rotulo: 'Abrir cliente', icone: ArrowRight, aoClicar: props.aoAbrirCliente },
						{ rotulo: 'Cadastrar outro', aoClicar: props.aoCadastrarOutro },
					],
				}
			case 'criando':
				return {
					titulo: 'O que o Hub faz',
					subtitulo: 'Agora, nesta ordem',
					passos: [
						{
							titulo: 'Confere o CPF',
							detalhe: 'Procurando cadastro com o mesmo número',
							selo: ['info', 'Em curso'],
						},
						{
							titulo: 'Oferece abrir um lead',
							detalhe: 'Assim que o cliente for criado',
							selo: ['neutro', 'Na fila'],
						},
					] satisfies Passo[],
					botoes: [
						{ rotulo: 'Criando cliente…', icone: LoaderCircle, desabilitado: true },
						{ rotulo: 'Cancelar', aoClicar: props.aoCancelar },
					],
				}
			default:
				return {
					titulo: 'O que o Hub faz',
					subtitulo: 'Ao salvar este cadastro',
					passos: [
						{
							titulo: 'Confere o CPF',
							detalhe: 'Se já existir, abre o cliente em vez de criar outro',
							selo: ['info-neutro', 'Automático'],
						},
						{
							titulo: 'Oferece abrir um lead',
							detalhe: 'Para acompanhar o cliente no funil comercial',
							selo: ['neutro', 'Opcional'],
						},
					] satisfies Passo[],
					botoes: [
						{ rotulo: 'Criar cliente', icone: UserPlus, aoClicar: props.aoCriar },
						{ rotulo: 'Cancelar', aoClicar: props.aoCancelar },
					],
				}
		}
	})()

	return (
		<TelaHub
			navbar={{
				ativa: 'clientes',
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				temNotificacao: true,
				acao: { rotulo: 'Novo cliente', icone: UserPlus },
			}}
		>
			<Cabecalho
				titulo={criado ? 'Cliente criado' : 'Novo cliente'}
				subtitulo={
					criado
						? `${props.valores.nome} · cadastro feito agora`
						: 'Cadastro manual · Clientes · Administrador geral'
				}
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
							{lateral.botoes.map((b, i) => (
								<Botao
									key={b.rotulo}
									variante={i === 0 ? 'primario' : 'secundario'}
									icone={'icone' in b ? b.icone : undefined}
									desabilitado={'desabilitado' in b ? b.desabilitado : undefined}
									aoClicar={b.aoClicar}
								>
									{b.rotulo}
								</Botao>
							))}
						</div>
					</>
				}
			>
				<Painel
					titulo="Dados do cliente"
					subtitulo={criado ? 'Como ficou salvo' : 'Todos os campos são obrigatórios'}
				>
					<form
						className="dwhub-formulario"
						noValidate
						onSubmit={e => e.preventDefault()}
						onKeyDown={e => {
							// Enter num campo cria, como o botão. Sem botão de submit escondido: a régua
							// de fidelidade trata controle fora do catálogo como montado à mão.
							if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !criando && !criado) {
								e.preventDefault()
								props.aoCriar?.()
							}
						}}
					>
						<div className="dwhub-formulario-linha">
							{campo('nome')}
							{campo('cpf')}
						</div>
						<div className="dwhub-formulario-linha">
							{campo('telefone')}
							{campo('email')}
						</div>
						<div className="dwhub-formulario-linha">
							{criado ? (
								<Campo
									rotulo={ROTULO_DO_CAMPO.corretorId}
									icone={UserRoundCheck}
									ajuda={AJUDA.corretorId}
									value={corretor}
									readOnly
								/>
							) : (
								<CampoDeEscolha
									rotulo={ROTULO_DO_CAMPO.corretorId}
									icone={UserRoundCheck}
									ajuda={AJUDA.corretorId}
									opcoes={props.corretores}
									vazio="Escolha o corretor"
									value={props.valores.corretorId}
									disabled={criando}
									onChange={e => props.aoMudar?.('corretorId', e.target.value)}
								/>
							)}
						</div>
						{nota}
					</form>
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
