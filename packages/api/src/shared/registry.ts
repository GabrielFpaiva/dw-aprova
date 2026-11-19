import {
	ContasDeAcesso,
	DrizzleRegistroDeAcessoNegado,
	MockContasDeAcesso,
	MockRegistroDeAcessoNegado,
	RegistroDeAcessoNegado,
	SupabaseContasDeAcesso,
} from '@shared/auth'
import { Carimbador, MockCarimbador, PdfLibCarimbador } from '@shared/pdf'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ConsultaCreditoNaoConfigurada,
	ConsultaCreditoProvider,
	MockConsultaCreditoProvider,
	SerasaConsultaCreditoProvider,
} from './credito'
import { EmailProvider, MockEmailProvider, ResendEmailProvider } from './email'
import { DespachoDeNotificacoes } from './notificacao/despacho'
import {
	IdentidadeNoCelular,
	MockProvaDeVidaProvider,
	ProvaDeVidaNaoConfigurada,
	ProvaDeVidaProvider,
} from './provaDeVida'
import { FcmPushProvider, MockPushProvider, PushNaoConfigurado, PushProvider } from './push'
import {
	CopiaStorage,
	DocumentoStorage,
	FotoStorage,
	MockCopiaStorage,
	MockDocumentoStorage,
	MockFotoStorage,
	SupabaseCopiaStorage,
	SupabaseDocumentoStorage,
	SupabaseFotoStorage,
} from './storage'

/**
 * O que é de infraestrutura e não pertence a um agregado só.
 *
 * `integration` usa a implementação real, como o registry da jornada faz com o Drizzle: o
 * modo existe justamente para exercitar o serviço de verdade.
 *
 * A consulta de crédito vai de mock em `integration` para a bateria não depender de bureau. O
 * Serasa de verdade tem teste próprio, pulado sem credencial.
 */

/**
 * A consulta de crédito liga quando as duas coisas existem: `SERASA_*` no ambiente **e** o
 * `consultar` do adaptador escrito. Com `SERASA_CLIENT_ID` o registry já entrega o
 * `SerasaConsultaCreditoProvider`, mas ele segue `configurado = false` até o `fetch` chegar — a
 * credencial sozinha não liga nada. Sem a credencial fica `ConsultaCreditoNaoConfigurada`, também
 * `configurado = false`. Nos dois casos o Hub e o app se comportam como antes da consulta existir:
 * cadastro do Hub sem jornada, jornada do app parada em `CPF_INFORMADO`. Decisão A do produto
 * (24/09): sem isso, todo cadastro do Hub ficaria pendente até o contrato do Serasa sair.
 */
const creditoDeProducao = process.env.SERASA_CLIENT_ID
	? SerasaConsultaCreditoProvider
	: ConsultaCreditoNaoConfigurada

/**
 * O push só vira FCM quando a credencial existir no ambiente.
 *
 * Diferente do e-mail, que entrega `ResendEmailProvider` em `real` e quebra o boot sem
 * chave, aqui a ausência é o estado esperado: o projeto do Firebase não foi provisionado e
 * o `packages/app`, que receberia a mensagem, não foi construído. Derrubar a API por causa
 * disso pararia a rotina diária inteira, que faz muito mais que push.
 *
 * No dia em que `FCM_SERVICE_ACCOUNT` entrar no ambiente, a troca acontece sozinha, sem
 * mexer em código.
 *
 * Até lá produção recebe o `PushNaoConfigurado`, que **falha** todo envio, e não o mock, que
 * devolveria `ENTREGUE` sem entregar: o consumidor marcaria o aviso como enviado e a mensagem
 * sumiria em silêncio, sem ficar retentável quando a credencial chegasse.
 */
const pushDeProducao = process.env.FCM_SERVICE_ACCOUNT ? FcmPushProvider : PushNaoConfigurado

/**
 * A identidade no celular (task 29, frente 4; spec de 17/11) liga só com `IDENTIDADE_NO_CELULAR=true`, e só depois que
 * a DW aprovar os termos. Sem ela, produção segue sem a identidade (`ProvaDeVidaNaoConfigurada`, `configurado =
 * false`): o app no explorar com a faixa "Em breve", e a trava da negociação do cliente do app desligada (R2).
 */
const provaDeVidaDeProducao =
	process.env.IDENTIDADE_NO_CELULAR === 'true' ? IdentidadeNoCelular : ProvaDeVidaNaoConfigurada
export const SHARED_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: PushProvider, instance: MockPushProvider },
		{ token: DocumentoStorage, instance: MockDocumentoStorage },
		{ token: FotoStorage, instance: MockFotoStorage },
		{ token: CopiaStorage, instance: MockCopiaStorage },
		{ token: ContasDeAcesso, instance: MockContasDeAcesso },
		{ token: Carimbador, instance: MockCarimbador },
		{ token: EmailProvider, instance: MockEmailProvider },
		{ token: RegistroDeAcessoNegado, instance: MockRegistroDeAcessoNegado },
		{ token: DespachoDeNotificacoes, instance: DespachoDeNotificacoes },
		{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider },
		{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider },
	],
	integration: [
		{ token: PushProvider, instance: MockPushProvider },
		{ token: DocumentoStorage, instance: SupabaseDocumentoStorage },
		{ token: FotoStorage, instance: SupabaseFotoStorage },
		{ token: CopiaStorage, instance: SupabaseCopiaStorage },
		{ token: ContasDeAcesso, instance: SupabaseContasDeAcesso },
		{ token: Carimbador, instance: PdfLibCarimbador },
		{ token: EmailProvider, instance: MockEmailProvider },
		{ token: RegistroDeAcessoNegado, instance: DrizzleRegistroDeAcessoNegado },
		{ token: DespachoDeNotificacoes, instance: DespachoDeNotificacoes },
		{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider },
		{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider },
	],
	real: [
		{ token: PushProvider, instance: pushDeProducao },
		{ token: DocumentoStorage, instance: SupabaseDocumentoStorage },
		{ token: FotoStorage, instance: SupabaseFotoStorage },
		{ token: CopiaStorage, instance: SupabaseCopiaStorage },
		{ token: ContasDeAcesso, instance: SupabaseContasDeAcesso },
		{ token: Carimbador, instance: PdfLibCarimbador },
		{ token: EmailProvider, instance: ResendEmailProvider },
		{ token: RegistroDeAcessoNegado, instance: DrizzleRegistroDeAcessoNegado },
		{ token: DespachoDeNotificacoes, instance: DespachoDeNotificacoes },
		{ token: ConsultaCreditoProvider, instance: creditoDeProducao },
		{ token: ProvaDeVidaProvider, instance: provaDeVidaDeProducao },
	],
}
