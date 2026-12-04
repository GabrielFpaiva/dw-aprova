import 'reflect-metadata'
import { rotasInternas as anotacaoInterno } from '@anotacao/handlers'
import { INSTANCE_REGISTRY as ANOTACAO_REGISTRY } from '@anotacao/registry'
import { Atendente } from '@atendimento/Atendente'
import { AvisoAoResponsavel } from '@atendimento/AvisoAoResponsavel'
import { webhookDoInstagram } from '@atendimento/handlers'
import { atendimentoLigado } from '@atendimento/ligado'
import { INSTANCE_REGISTRY as ATENDIMENTO_REGISTRY } from '@atendimento/registry'
import { ReceberMensagem } from '@atendimento/usecases'
import { rotasExternas as clienteExterno, rotasInternas as clienteInterno } from '@cliente/handlers'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { rotasInternas as conducaoInterno } from '@conducao/handlers'
import { INSTANCE_REGISTRY as CONDUCAO_REGISTRY } from '@conducao/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import {
	rotasExternas as dispositivoExterno,
	rotasInternas as dispositivoInterno,
} from '@dispositivo/handlers'
import { INSTANCE_REGISTRY as DISPOSITIVO_REGISTRY } from '@dispositivo/registry'
import { rotasExternas as documentoExterno, rotasInternas as documentoInterno } from '@documento/handlers'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { rotasInternas as equipeInterno } from '@equipe/handlers'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import {
	rotasExternas as rotasEstoqueExternas,
	rotasInternas as rotasEstoqueInternas,
} from '@estoque/handlers'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { rotasInternas as financeiroInterno } from '@financeiro/handlers'
import { INSTANCE_REGISTRY as FINANCEIRO_REGISTRY } from '@financeiro/registry'
import {
	rotasExternas as financiamentoExterno,
	rotasInternas as financiamentoInterno,
} from '@financiamento/handlers'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { rotasInternas as followUpInterno } from '@followup/handlers'
import { INSTANCE_REGISTRY as FOLLOWUP_REGISTRY } from '@followup/registry'
import { rotasInternas as hubInterno } from '@hub/handlers'
import { INSTANCE_REGISTRY as HUB_REGISTRY } from '@hub/registry'
import { rotasExternas as identidadeExterno } from '@identidade/handlers'
import { INSTANCE_REGISTRY as IDENTIDADE_REGISTRY } from '@identidade/registry'
import { rotasExternas as identificacaoExterno } from '@identificacao/handlers'
import { INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY } from '@identificacao/registry'
import { rotasExternas as interesseExterno, rotasInternas as interesseInterno } from '@interesse/handlers'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { rotasInternas as jornadaInterno, rotasExternas as rotasJornada } from '@jornada/handlers'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { rotasExternas as leadExterno, rotasInternas as leadInterno } from '@lead/handlers'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { rotasInternas as metaInterno } from '@meta/handlers'
import { INSTANCE_REGISTRY as META_REGISTRY } from '@meta/registry'
import { rotasExternas as negociacaoExterno, rotasInternas as negociacaoInterno } from '@negociacao/handlers'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { rotasInternas as notificacaoInterno } from '@notificacao/handlers'
import { INSTANCE_REGISTRY as NOTIFICACAO_REGISTRY } from '@notificacao/registry'
import { rotasInternas as preAnaliseInterno } from '@pre-analise/handlers'
import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import { rotasInternas as regraInterno } from '@regra/handlers'
import { INSTANCE_REGISTRY as REGRA_REGISTRY } from '@regra/registry'
import { rotasInternas as rotinaInterno } from '@rotina/handlers'
import { INSTANCE_REGISTRY as ROTINA_REGISTRY } from '@rotina/registry'
import { pool } from '@shared/db/drizzle/client'
import { createApp } from '@shared/http/App'
import { appDoClienteAberto } from '@shared/http/middlewares/PortaDoApp'
import { lerVersao } from '@shared/http/versao'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { DespachoDeNotificacoes, definirDespacho } from '@shared/notificacao/despacho'
import { SHARED_REGISTRY } from '@shared/registry'
import { registerAll } from '@shared/types/Registry'
import { rotasInternas as solicitacaoInterno } from '@solicitacao/handlers'
import { INSTANCE_REGISTRY as SOLICITACAO_REGISTRY } from '@solicitacao/registry'
import { rotasExternas as titularExterno, rotasInternas as titularInterno } from '@titular/handlers'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { rotasInternas as visitaInterno } from '@visita/handlers'
import { INSTANCE_REGISTRY as VISITA_REGISTRY } from '@visita/registry'
import { container } from 'tsyringe-neo'

registerAll(container, SHARED_REGISTRY.real)
registerAll(container, INSTANCE_REGISTRY.real)
registerAll(container, IDENTIDADE_REGISTRY.real)
registerAll(container, CREDITO_REGISTRY.real)
registerAll(container, CLIENTE_REGISTRY.real)
registerAll(container, IDENTIFICACAO_REGISTRY.real)
registerAll(container, DISPOSITIVO_REGISTRY.real)
registerAll(container, DOCUMENTO_REGISTRY.real)
registerAll(container, LEAD_REGISTRY.real)
registerAll(container, ESTOQUE_REGISTRY.real)
registerAll(container, EQUIPE_REGISTRY.real)
registerAll(container, META_REGISTRY.real)
registerAll(container, INTERESSE_REGISTRY.real)
registerAll(container, NEGOCIACAO_REGISTRY.real)
registerAll(container, ANOTACAO_REGISTRY.real)
registerAll(container, ATENDIMENTO_REGISTRY.real)
registerAll(container, SOLICITACAO_REGISTRY.real)
registerAll(container, CONDUCAO_REGISTRY.real)
registerAll(container, TITULAR_REGISTRY.real)
registerAll(container, FINANCIAMENTO_REGISTRY.real)
registerAll(container, FINANCEIRO_REGISTRY.real)
registerAll(container, FOLLOWUP_REGISTRY.real)
registerAll(container, VISITA_REGISTRY.real)
registerAll(container, HUB_REGISTRY.real)
registerAll(container, NOTIFICACAO_REGISTRY.real)
registerAll(container, REGRA_REGISTRY.real)
registerAll(container, ROTINA_REGISTRY.real)
registerAll(container, PRE_ANALISE_REGISTRY.real)
definirDespacho(() => container.resolve(DespachoDeNotificacoes))

const origens = process.env.CORS_ORIGINS?.split(',').filter(Boolean)
/** A fila da Duda: o webhook agenda, e ao subir retoma quem ficou sem resposta (Render reinicia a cada merge). */
const atendente = container.resolve(Atendente)

const app = createApp(
	[
		rotasJornada,
		jornadaInterno,
		dispositivoExterno,
		dispositivoInterno,
		identificacaoExterno,
		clienteExterno,
		identidadeExterno,
		clienteInterno,
		documentoExterno,
		documentoInterno,
		leadExterno,
		leadInterno,
		rotasEstoqueExternas,
		rotasEstoqueInternas,
		equipeInterno,
		metaInterno,
		interesseExterno,
		interesseInterno,
		negociacaoExterno,
		negociacaoInterno,
		anotacaoInterno,
		solicitacaoInterno,
		conducaoInterno,
		titularExterno,
		titularInterno,
		financiamentoInterno,
		financeiroInterno,
		followUpInterno,
		financiamentoExterno,
		visitaInterno,
		hubInterno,
		notificacaoInterno,
		regraInterno,
		rotinaInterno,
		preAnaliseInterno,
	],
	{
		origens,
		versao: () => lerVersao(pool),
		rotasCruas: [
			webhookDoInstagram(
				() => container.resolve(ReceberMensagem),
				id => atendente.agendar(id),
			),
		],
	},
)
const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({ port, fetch: app.fetch })

console.log(`api ouvindo em http://localhost:${server.port}`)

if (atendimentoLigado()) {
	atendente
		.retomar()
		.then(quantas => quantas && console.log(`[atendimento] ${quantas} conversa(s) retomada(s)`))
		.catch(erro => console.error(`[atendimento] retomada falhou\n${erroParaOLog(erro)}`))
	// o e-mail ao Gabriel que falhou ou não saiu antes do reinício (D-15); a chave do Resend não deixa sair duas vezes
	container
		.resolve(AvisoAoResponsavel)
		.reenviarPendentes()
		.then(quantas => quantas && console.log(`[atendimento] ${quantas} aviso(s) ao Gabriel conferido(s)`))
		.catch(erro => console.error(`[atendimento] reenvio dos avisos falhou\n${erroParaOLog(erro)}`))
}
console.info(`[api] rotas de escrita do app do cliente: ${appDoClienteAberto() ? 'abertas' : 'fechadas'}`)
