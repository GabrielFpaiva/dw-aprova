import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'
import type { IniciarEnvio } from '../lib/envio'
import type { Plataforma } from '../push/push'
import type { Cliente } from './cliente'
import type {
	CorpoDaIdentidade,
	Empreendimento,
	EstadoCivil,
	ItemDaVitrine,
	Jornada,
	MeuFinanciamento,
	MeuInteresse,
	MeuPedidoDeExclusao,
	MeusDados,
	MinhaNegociacao,
	PreferenciaAndar,
	RespostaDaIdentificacao,
	RespostaDaJornada,
	RespostaDaVerificacao,
	RespostaDoContato,
	RespostaDoCredito,
	RespostaDosMeusDocumentos,
	SituacaoDaIdentidade,
	TipoRenda,
} from './tipos'

const post = (corpo: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(corpo) })
const put = (corpo: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(corpo) })
const publico = { autenticado: false }

/**
 * As rotas que o app chama. O `codigoCorretor` vai na verificação, que é onde a API o usa: é lá que o cliente novo
 * nasce com o corretor do link (`VerificarCodigo`). Na identificação ele é aceito e ignorado.
 */
export function criarApi(c: Cliente) {
	return {
		identificar: (cpf: string) =>
			c.pedir<RespostaDaIdentificacao>(
				'/clientes/identificacao',
				post({ cpf, aceite: { versao: TERMOS_VIGENTES } }),
				publico,
			),
		informarContato: (desafioId: string, email: string) =>
			c.pedir<RespostaDoContato>('/clientes/identificacao/contato', post({ desafioId, email }), publico),
		reenviar: (desafioId: string) =>
			c.pedir<RespostaDoContato>('/clientes/identificacao/reenviar', post({ desafioId }), publico),
		verificarCodigo: (p: { desafioId: string; codigo: string; cpf: string; codigoCorretor?: string }) =>
			c.pedir<RespostaDaVerificacao>('/clientes/identificacao/codigo', post(p), publico),
		obterJornada: () => c.pedir<Jornada>('/jornada'),
		avaliarCredito: () => c.pedir<RespostaDoCredito>('/jornada/credito', post({})),
		vitrine: () => c.pedir<{ empreendimentos: ItemDaVitrine[] }>('/vitrine/empreendimentos', {}, publico),
		obterEmpreendimento: (id: string) =>
			c.pedir<{ empreendimento: Empreendimento }>(`/empreendimentos/${encodeURIComponent(id)}`),
		registrarInteresse: (p: { empreendimentoId: string; preferenciaAndar: PreferenciaAndar }) =>
			c.pedir<{ id: string }>('/interesses', post(p)),
		obterNegociacao: () => c.pedir<MinhaNegociacao>('/negociacao'),
		obterFinanciamento: () => c.pedir<MeuFinanciamento>('/financiamento'),
		obterInteresse: () => c.pedir<MeuInteresse>('/interesse'),
		obterMeusDados: () => c.pedir<MeusDados>('/cliente'),
		/** Apple 5.1.1(v): abre o pedido de exclusão da conta. A equipe analisa; nada é apagado na hora. O cliente vem do token. */
		pedirExclusaoDaConta: () =>
			c.pedir<{ pedidoId: string; situacao: string }>('/titular/eliminacao', post({})),
		obterMeuPedidoDeExclusao: () => c.pedir<MeuPedidoDeExclusao>('/titular/eliminacao'),
		/**
		 * Sem token curto: quem sai pode estar com ele vencido, e o refresh é o que identifica a sessão. O 401 dele não é
		 * a sessão que caiu: o "Sair" segue (`lib/sair.ts`).
		 */
		encerrarSessao: (refreshToken: string) =>
			c.pedir<{ encerrada: true }>('/clientes/sessao/encerrar', post({ refreshToken }), publico),
		/** O chat da Duda vai sem o token: a conversa não se liga ao cadastro (C-6 da spec dela). */
		situacaoDoChat: () => c.pedir<{ ligado: boolean }>('/chat', {}, publico),
		conversarNoChat: (p: { texto: string; sessao?: string }) =>
			c.pedir<{ sessao: string; respostas: string[]; whatsapp: boolean }>(
				'/chat/mensagens',
				{ ...post({ canal: 'APP', ...p }), signal: AbortSignal.timeout(60_000) },
				publico,
			),
		listarMeusDocumentos: () => c.pedir<RespostaDosMeusDocumentos>('/meus-documentos'),
		iniciarEnvioDaLeva: (p: {
			tipo: string
			nomeArquivo: string
			contentType: string
			tamanhoBytes: number
		}) => c.pedir<{ documentoId: string; uploadUrl: string; expiresAt: string }>('/meus-documentos', post(p)),
		confirmarEnvioDaLeva: (id: string) =>
			c.pedir<{ situacao: string }>(`/meus-documentos/${encodeURIComponent(id)}/confirmar`, post({})),
		/** A plataforma vem do plugin (Android ou web, task 30). O cliente vem do token curto, nunca do corpo. */
		registrarDispositivo: (token: string, plataforma: Plataforma) =>
			c.pedir('/dispositivos', post({ token, plataforma })),
		/** `POST`, e não `DELETE`: o `DELETE` não lê corpo, e o token vai no corpo. */
		removerDispositivo: (token: string) => c.pedir('/dispositivos/remocao', post({ token })),
		/** A 04A: o aceite do rosto (R6) vai com a versão vigente dos termos, como o da identificação. */
		/** O resultado da conferência no celular (spec de 17/11), com o consentimento do rosto da 04A. Sem a selfie. */
		registrarIdentidade: (corpo: CorpoDaIdentidade) =>
			c.pedir<{ situacao: SituacaoDaIdentidade }>(
				'/identidade',
				post({ consentimento: { versao: TERMOS_VIGENTES }, ...corpo }),
			),
		/** A pré-aprovação (task 29, frente 4): a renda da 05B, os documentos da primeira leva, a análise e a conta. */
		informarRenda: (p: { tipo: TipoRenda }) => c.pedir<RespostaDaJornada>('/jornada/renda', post(p)),
		/**
		 * Task 106 (D): o cliente declara o estado civil (05B e 20.1). O mesmo valor de novo não grava nada (C-D2), então
		 * repetir é seguro.
		 */
		declararEstadoCivil: (p: { estadoCivil: EstadoCivil }) =>
			c.pedir<{ estadoCivil: EstadoCivil }>('/cliente/estado-civil', put(p)),
		iniciarDocumento: (
			p: Parameters<IniciarEnvio>[0] & {
				tipo: 'CONTRACHEQUE' | 'EXTRATO_BANCARIO' | 'COMPROVANTE_RESIDENCIA'
			},
		) =>
			c.pedir<{ documentoId: string; uploadUrl: string; documentosEnviados: number }>(
				'/documentos/onboarding',
				post(p),
			),
		confirmarDocumento: (id: string) =>
			c.pedir<{ situacao: string; documentosEnviados: number }>(
				`/documentos/onboarding/${encodeURIComponent(id)}/confirmar`,
				post({}),
			),
		enviarParaAnalise: () => c.pedir<RespostaDaJornada>('/jornada/analise', post({})),
		/** Task 119 (D-2): o nome e o WhatsApp do cadastro, em qualquer estado. Repetir grava o mesmo valor. */
		informarContatoDaJornada: (p: { nome: string; whatsapp: string }) =>
			c.pedir<RespostaDaJornada>('/jornada/contato', post(p)),
		/** Task 119 (D-3): sem corpo; o contato já está no cadastro (senão, 409 `CONTATO_NAO_INFORMADO`). */
		criarConta: () => c.pedir<RespostaDaJornada>('/jornada/conta', post({})),
	}
}

export type Api = ReturnType<typeof criarApi>
