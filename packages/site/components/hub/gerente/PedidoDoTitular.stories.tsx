import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Ban, FileDown, Pause, RefreshCw, RotateCcw, Send, ShieldCheck } from 'lucide-react'
import type { ComponentProps } from 'react'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { CopiaDosDados, CorrecaoDeDados, DescricaoDoPedido, RespostaEnviada } from './ColunaDoPedido'
import {
	ComentarPedido,
	ConfirmarIdentidade,
	PausarPedido,
	RecusarPedido,
	ResponderPedido,
} from './DialogosDoPedido'
import { NAVBAR_DO_GERENTE } from './navbar'
import { PedidoDoTitular } from './PedidoDoTitular'

const meta: Meta<typeof PedidoDoTitular> = {
	title: 'Hub/Admin/A16 Pedido do titular',
	component: PedidoDoTitular,
	parameters: { layout: 'fullscreen' },
	// Ligada, navega de volta à A15 com o A15.1 aberto; aqui é só o botão da navbar existir.
	args: { aoRegistrar: () => {} },
}
export default meta

type Props = ComponentProps<typeof PedidoDoTitular>

/** A16.6: "Com quem compartilhamos", recém-recebido, identidade ainda não conferida. */
const recebido: Props = {
	iniciais: 'GF',
	aoRegistrar: () => {},
	titular: { iniciais: 'RM' },
	titulo: 'Com quem compartilhamos · Rafael Menezes',
	situacao: { texto: 'Vence em 13 dias · 06/10', tom: 'neutro' },
	dados:
		'Recebido em 21/09 por WhatsApp  ·  registrado por Gabriel Fernandes  ·  identidade ainda não conferida',
	acoes: [
		{ rotulo: 'Pausar prazo', icone: Pause, variante: 'secundario' },
		{ rotulo: 'Confirmar identidade', icone: ShieldCheck, variante: 'primario' },
	],
	pedido: [
		{ rotulo: 'Tipo', valor: 'Com quem compartilhamos' },
		{ rotulo: 'Canal', valor: 'WhatsApp' },
		{ rotulo: 'Identidade', valor: 'Não conferida', tom: 'apagado' },
		{ rotulo: 'Recebido em', valor: '21/09/2026' },
		{ rotulo: 'Prazo', valor: '06/10/2026' },
		{ rotulo: 'Titular', valor: 'Cliente · CPF •••.521.•••-••' },
	],
	situacaoDoTitular: [
		{ rotulo: 'Negociação', valor: 'Sem negociação ativa', tom: 'apagado' },
		{ rotulo: 'Processo de financiamento', valor: '—', tom: 'apagado' },
		{ rotulo: 'Contrato assinado', valor: 'Não' },
		{ rotulo: 'Corretor', valor: 'Marina Souza' },
		{ rotulo: 'Correspondente', valor: '—', tom: 'apagado' },
	],
	hrefDoCliente: '/dwhub/clientes/1',
	historico: [
		{ id: '1', rotulo: 'Recebido', quando: '21/09', tom: 'feito' },
		{ id: '2', rotulo: 'Identidade confirmada', quando: 'pendente', tom: 'pendente', icone: ShieldCheck },
		{ id: '3', rotulo: 'Resposta ao titular', quando: 'pendente', tom: 'pendente' },
	],
	children: (
		<DescricaoDoPedido
			subtitulo="Como chegou pelo WhatsApp, nas palavras dele"
			descricao="Quero saber com quem vocês compartilham meus dados e os documentos que mandei para o financiamento."
			nota="Confirme a identidade antes de responder: pelo contato cadastrado ou conferindo um documento."
		/>
	),
}

/** A16.3: correção em análise, com processo ativo na Caixa. */
const correcao: Props = {
	iniciais: 'GF',
	aoRegistrar: () => {},
	titular: { iniciais: 'BF' },
	titulo: 'Correção de dados · Bruna Ferraz',
	situacao: { texto: 'Vence em 5 dias · 28/09', tom: 'info' },
	dados:
		'Recebido em 13/09 por telefone  ·  registrado por Gabriel Fernandes  ·  identidade conferida por documento',
	acoes: [
		{ rotulo: 'Pausar prazo', icone: Pause, variante: 'secundario' },
		{ rotulo: 'Recusar pedido', icone: Ban, variante: 'secundario' },
		{ rotulo: 'Enviar resposta', icone: Send, variante: 'primario' },
	],
	pedido: [
		{ rotulo: 'Tipo', valor: 'Correção' },
		{ rotulo: 'Canal', valor: 'Telefone' },
		{ rotulo: 'Identidade', valor: 'Documento conferido' },
		{ rotulo: 'Recebido em', valor: '13/09/2026' },
		{ rotulo: 'Prazo', valor: '28/09/2026' },
		{ rotulo: 'Titular', valor: 'Cliente · CPF •••.093.•••-••' },
	],
	situacaoDoTitular: [
		{ rotulo: 'Negociação', valor: 'Financiamento em andamento' },
		{ rotulo: 'Processo de financiamento', valor: 'Documentação enviada · 2026-0912' },
		{ rotulo: 'Contrato assinado', valor: 'Não' },
		{ rotulo: 'Corretor', valor: 'Fernanda Melo' },
		{ rotulo: 'Correspondente', valor: 'Rodrigo Caldas' },
	],
	hrefDoCliente: '/dwhub/clientes/2',
	historico: [
		{ id: '1', rotulo: 'Recebido', quando: '13/09', tom: 'feito' },
		{ id: '2', rotulo: 'Identidade confirmada', quando: '13/09', tom: 'feito' },
		{ id: '3', rotulo: 'Em análise', quando: '14/09', tom: 'atual' },
		{ id: '4', rotulo: 'Resposta ao titular', quando: 'pendente', tom: 'pendente' },
	],
	children: (
		<CorrecaoDeDados
			valores={{
				nome: 'Bruna Ferraz',
				email: 'bruna.ferraz@gmail.com',
				telefone: '(83) 9 8841-2207',
				endereco: 'Rua das Trincheiras, 100 · Centro',
			}}
			aviso="Rodrigo Caldas (correspondente) e Fernanda Melo (corretor) serão avisados: há negociação ativa. O aviso fica no histórico."
		/>
	),
}

export const Recebido: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.6 Pedido recebido',
	parameters: { fidelity: { pen: 'LLkFO', kind: 'screens' } },
	args: recebido,
}

export const Correcao: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.3 Pedido de correção',
	parameters: { fidelity: { pen: 'B4eprU', kind: 'screens' } },
	args: correcao,
}

export const EnvioFalhou: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.7 Envio falhou',
	parameters: { fidelity: { pen: 'iYymZ', kind: 'screens' } },
	args: {
		...correcao,
		situacao: { texto: 'Envio falhou', tom: 'danger' },
		dados: 'Respondido em 23/09  ·  o e-mail não chegou ao titular  ·  identidade conferida por documento',
		acoes: [{ rotulo: 'Reenviar resposta', icone: RotateCcw, variante: 'primario' }],
		historico: [
			{ id: '1', rotulo: 'Recebido', quando: '13/09', tom: 'feito' },
			{ id: '2', rotulo: 'Identidade confirmada', quando: '13/09', tom: 'feito' },
			{ id: '3', rotulo: 'Em análise', quando: '14/09', tom: 'feito' },
			{ id: '4', rotulo: 'Dados corrigidos: e-mail e endereço', quando: '14/09', tom: 'feito' },
			{ id: '5', rotulo: 'Correspondente e corretor avisados', quando: '14/09', tom: 'feito' },
			{ id: '6', rotulo: 'Resposta ao titular', quando: 'falhou', tom: 'falha' },
		],
		children: (
			<RespostaEnviada
				subtitulo="Anexada ao pedido em 23/09 · para bruna.ferraz@gmail.com"
				texto="Olá, Bruna. Corrigimos o seu e-mail e o seu endereço no cadastro, como você pediu. O correspondente foi avisado para atualizar os dados no banco."
				falhou
			/>
		),
	},
}

export const ConfirmandoIdentidade: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.1 Confirmar identidade',
	parameters: { fidelity: { pen: 'c41Nn', kind: 'screens' } },
	args: {
		...recebido,
		dialogo: <ConfirmarIdentidade titular="Rafael Menezes · CPF •••.521.•••-••" meio="CONTATO_CADASTRADO" />,
	},
}

export const Pausando: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.2 Pausar pedido',
	parameters: { fidelity: { pen: 'YnG4w', kind: 'screens' } },
	args: {
		...recebido,
		dialogo: (
			<PausarPedido
				titular="Rafael Menezes · CPF •••.521.•••-••"
				texto="Foto de um documento com CPF, para conferir a identidade."
				aviso="Hoje faltam 13 dias. Ao retomar, o vencimento anda o tempo em que o pedido ficou parado."
			/>
		),
	},
}

export const Respondendo: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.4 Enviar resposta',
	parameters: { fidelity: { pen: 'RJzqU', kind: 'screens' } },
	args: {
		...correcao,
		dialogo: (
			<ResponderPedido
				titular="Bruna Ferraz · CPF •••.093.•••-••"
				email="bruna.ferraz@gmail.com"
				canal={null}
				texto="Olá, Bruna. Corrigimos o seu e-mail e o seu endereço no cadastro, como você pediu. O correspondente foi avisado para atualizar os dados no banco."
			/>
		),
	},
}

export const Recusando: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.5 Recusar pedido',
	parameters: { fidelity: { pen: 'rSouz', kind: 'screens' } },
	args: {
		...correcao,
		dialogo: (
			<RecusarPedido
				titular="Bruna Ferraz · CPF •••.093.•••-••"
				motivo="OBRIGACAO_LEGAL"
				complemento="O nome precisa seguir o documento enviado ao banco."
				texto="Olá, Bruna. Não conseguimos corrigir o nome agora: ele precisa seguir o documento do processo."
			/>
		),
	},
}

export const Comentando: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.8 Comentar',
	parameters: { fidelity: { pen: 'aF8MN', kind: 'screens' } },
	args: {
		...recebido,
		dialogo: (
			<ComentarPedido
				titular="Rafael Menezes · CPF •••.521.•••-••"
				texto="Titular ligou perguntando do prazo. Expliquei que a resposta sai até 06/10."
			/>
		),
	},
}

/** A16.9–A16.11: o mesmo pedido de correção da Bruna, agora um pedido de cópia dos dados. */
const copia: Props = {
	...correcao,
	titulo: 'Cópia dos dados · Bruna Ferraz',
	pedido: correcao.pedido.map(linha =>
		linha.rotulo === 'Tipo' ? { ...linha, valor: 'Cópia dos dados' } : linha,
	),
}

const descricaoDaCopia = (
	<DescricaoDoPedido
		subtitulo="Como chegou pelo telefone, nas palavras dele"
		descricao="Quero uma cópia de tudo o que vocês têm sobre mim: meus dados e os documentos que mandei."
	/>
)

export const CopiaNaoGerada: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.9 Cópia dos dados (não gerada)',
	parameters: { fidelity: { pen: 'jdUei', kind: 'screens' } },
	args: {
		...copia,
		children: (
			<>
				{descricaoDaCopia}
				<CopiaDosDados
					copia={{ tipo: 'nao-gerada' }}
					semEmail={false}
					acao={{ rotulo: 'Gerar cópia', icone: FileDown, variante: 'primario' }}
				/>
			</>
		),
	},
}

export const CopiaGerada: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.10 Cópia gerada (titular sem e-mail)',
	parameters: { fidelity: { pen: 'oJTDe', kind: 'screens' } },
	args: {
		...copia,
		children: (
			<>
				{descricaoDaCopia}
				<CopiaDosDados
					copia={{
						tipo: 'gerada',
						geradaEm: '24/09',
						expiraEm: '01/10',
						conteudo: '5 seções com dados · 3 documentos · 4,2 MB',
					}}
					semEmail
					acao={{
						rotulo: 'Gerar de novo',
						icone: RefreshCw,
						variante: 'secundario',
						aviso: 'Os links já copiados deixam de valer.',
					}}
				/>
			</>
		),
	},
}

export const CopiaExpirada: StoryObj<typeof PedidoDoTitular> = {
	name: 'A16.11 Cópia expirada (respondido)',
	parameters: { fidelity: { pen: 'C73IXm', kind: 'screens' } },
	args: {
		...copia,
		situacao: { texto: 'Respondido em 24/09', tom: 'green' },
		acoes: [{ rotulo: 'Reenviar link', icone: Send, variante: 'primario' }],
		historico: [
			{ id: '1', rotulo: 'Recebido', quando: '13/09', tom: 'feito' },
			{ id: '2', rotulo: 'Identidade confirmada', quando: '13/09', tom: 'feito' },
			{ id: '3', rotulo: 'Em análise', quando: '14/09', tom: 'feito' },
			{ id: '4', rotulo: 'Resposta ao titular', quando: '24/09', tom: 'feito' },
		],
		children: (
			<>
				<RespostaEnviada
					subtitulo="Anexada ao pedido em 24/09 · para bruna.ferraz@gmail.com"
					texto="Olá, Bruna. Segue a cópia dos seus dados e dos documentos que você nos enviou. Os links estão logo abaixo deste texto."
					falhou={false}
				/>
				<CopiaDosDados copia={{ tipo: 'expirada', expirouEm: '01/10' }} semEmail={false} respondido />
			</>
		),
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A16} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
