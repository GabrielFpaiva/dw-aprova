import {
	ETAPA_BANCARIA,
	type EtapaBancaria,
	rotuloNoCabecalho,
	SITUACAO_NEGOCIACAO,
	type SituacaoNegociacao,
} from '@/components/hub/etapas'
import { NOME_DO_DOCUMENTO } from '@/components/hub/gerente/conectadas/documentos'
import { MOTIVO_DE_RECUSA } from '@/components/hub/gerente/rotulosDoPedido'
import type { TipoEventoAuditoria } from '@/components/hub/ListaDeEventos'
import { ehPapelConhecido, papelLegivel } from '@/lib/papeis'
import { rotuloDoMes } from './desempenho'
import { BANCOS } from './envioAoBanco'
import { ehEstadoCivil, rotuloDoEstadoCivil } from './estadoCivil'
import { ETAPA_DO_FINANCEIRO, type EtapaDoFinanceiro } from './financeiro'
import { diaDoContato, motivoDoFollowUp } from './followUp'
import { dataHora, dinheiro, percentual } from './formatar'
import { rotuloDaTriagem } from './triagem'

/** Só a inicial desce; o nome que começa por sigla ("FGTS") fica como está. */
const inicialMinuscula = (texto: string) =>
	/^\p{Lu}{2}/u.test(texto) ? texto : texto.charAt(0).toLowerCase() + texto.slice(1)

/**
 * Como cada ação auditada se lê na tela — na A12 e nas abas Histórico do cliente (D05, B16) e da
 * negociação (B08). A API manda a ação e os dados crus; o título e o tipo (que decide ícone e tom)
 * são apresentação. Ação fora desta tabela ainda aparece — com o nome da ação e o desenho neutro —,
 * porque a trilha não pode esconder evento.
 */
const LEITURA_DA_ACAO: Record<string, { titulo: string; tipo: TipoEventoAuditoria }> = {
	baixar_documento: { titulo: 'Documento baixado', tipo: 'DOCUMENTO_BAIXADO' },
	obter_documento: { titulo: 'Documento aberto', tipo: 'DOCUMENTO_BAIXADO' },
	// a folha do lead aberto (130.3): a renda, o FGTS e a conversa, lidos pela gerente ou pelo corretor
	ler_lead_aberto: { titulo: 'Folha do lead aberta', tipo: 'DOCUMENTO_BAIXADO' },
	abrir_arquivo_do_documento: { titulo: 'Documento aberto', tipo: 'DOCUMENTO_BAIXADO' },
	iniciar_anexo: { titulo: 'Envio de documento iniciado', tipo: 'DOCUMENTO_ANEXADO' },
	confirmar_anexo: { titulo: 'Documento anexado', tipo: 'DOCUMENTO_ANEXADO' },
	// o documento fora da lista (task 89)
	pedir_documento_personalizado: { titulo: 'Documento fora da lista pedido', tipo: 'DOCUMENTO_ANEXADO' },
	// task 97: o pedido sem arquivo cancelado por quem pediu (ou pelo Gerente)
	cancelar_pedido_de_documento: { titulo: 'Pedido de documento cancelado', tipo: 'DOCUMENTO_ANEXADO' },
	iniciar_anexo_personalizado: {
		titulo: 'Envio de documento fora da lista iniciado',
		tipo: 'DOCUMENTO_ANEXADO',
	},
	enviar_documento_do_onboarding: { titulo: 'Documento enviado pelo cliente', tipo: 'DOCUMENTO_ANEXADO' },
	confirmar_documento_do_onboarding: { titulo: 'Documento enviado pelo cliente', tipo: 'DOCUMENTO_ANEXADO' },
	// a segunda leva e o reenvio do devolvido pelo app (task 31)
	iniciar_envio_da_leva: { titulo: 'Envio de documento iniciado pelo cliente', tipo: 'DOCUMENTO_ANEXADO' },
	confirmar_documento_da_leva: { titulo: 'Documento enviado pelo cliente', tipo: 'DOCUMENTO_ANEXADO' },
	aprovar_documento: { titulo: 'Documento aprovado', tipo: 'DOCUMENTO_ANEXADO' },
	devolver_documento: { titulo: 'Correção de documento solicitada', tipo: 'ACESSO_NEGADO' },
	recolher_anexo_abandonado: { titulo: 'Envio abandonado recolhido', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	registrar_retorno: { titulo: 'Conformidade registrada', tipo: 'RETORNO_CAIXA' },
	registrar_envio_a_caixa: { titulo: 'Documentação enviada ao banco', tipo: 'RETORNO_CAIXA' },
	// o protocolo do envio que a gerente registrou por fora, completado depois (revisão da #441)
	registrar_protocolo_do_envio: { titulo: 'Protocolo do envio registrado', tipo: 'RETORNO_CAIXA' },
	abrir_processo_caixa: { titulo: 'Processo de financiamento aberto', tipo: 'RETORNO_CAIXA' },
	avancar_etapa_bancaria: { titulo: 'Etapa do financiamento avançada', tipo: 'RETORNO_CAIXA' },
	registrar_simulacao: { titulo: 'Simulação cadastrada', tipo: 'RETORNO_CAIXA' },
	registrar_analise_de_credito: { titulo: 'Análise de crédito registrada', tipo: 'RETORNO_CAIXA' },
	// O print da análise (task 96): o envio, antes do registro, e cada download.
	iniciar_print_da_analise: { titulo: 'Envio do print da análise iniciado', tipo: 'DOCUMENTO_ANEXADO' },
	baixar_print_da_analise: { titulo: 'Print da análise aberto', tipo: 'DOCUMENTO_BAIXADO' },
	baixar_pdf_da_simulacao: { titulo: 'PDF da simulação aberto', tipo: 'DOCUMENTO_BAIXADO' },
	registrar_aceite_da_simulacao: { titulo: 'Cliente aceitou a simulação', tipo: 'TROCA_APROVADA' },
	// o "Refazer simulação" da C02 (task 87): o motivo sai na linha, como o da troca de unidade
	refazer_simulacao: { titulo: 'Simulação reaberta para refazer', tipo: 'RETORNO_CAIXA' },
	// a etapa de assinatura (task 03)
	iniciar_formulario: { titulo: 'Envio do formulário iniciado', tipo: 'DOCUMENTO_ANEXADO' },
	liberar_formulario: { titulo: 'Formulário liberado para assinatura', tipo: 'DOCUMENTO_ANEXADO' },
	baixar_formulario: { titulo: 'Formulário aberto', tipo: 'DOCUMENTO_BAIXADO' },
	registrar_entrevista_da_renda_informal: {
		titulo: 'Entrevista da renda informal feita',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	registrar_assinado_recebido: { titulo: 'Formulário assinado recebido', tipo: 'TROCA_APROVADA' },
	// o assinado com o PDF, pelo corretor (task 88)
	iniciar_assinado: { titulo: 'Envio do formulário assinado iniciado', tipo: 'DOCUMENTO_ANEXADO' },
	baixar_assinado: { titulo: 'Formulário assinado aberto', tipo: 'DOCUMENTO_BAIXADO' },
	resolver_pendencia: { titulo: 'Pendência do financiamento corrigida', tipo: 'RETORNO_CAIXA' },
	registrar_contrato_assinado: { titulo: 'Contrato assinado', tipo: 'TROCA_APROVADA' },
	// o pós-conformidade (task 68)
	registrar_pagamento_da_prefeitura: { titulo: 'Pagamento da prefeitura registrado', tipo: 'TROCA_APROVADA' },
	registrar_nota_emitida: { titulo: 'Nota emitida', tipo: 'DOCUMENTO_ANEXADO' },
	registrar_pagamento: { titulo: 'Pagamento registrado', tipo: 'TROCA_APROVADA' },
	encerrar_financeiro: { titulo: 'Financeiro encerrado', tipo: 'TROCA_APROVADA' },
	aprovar_solicitacao: { titulo: 'Solicitação aprovada', tipo: 'TROCA_APROVADA' },
	recusar_solicitacao: { titulo: 'Solicitação recusada', tipo: 'ACESSO_NEGADO' },
	abrir_solicitacao: { titulo: 'Solicitação aberta', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	cancelar_solicitacao: { titulo: 'Solicitação cancelada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	identificar_cliente: { titulo: 'Cliente identificado no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	informar_contato: { titulo: 'Contato informado no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	reenviar_codigo: { titulo: 'Código de acesso reenviado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	verificar_codigo: { titulo: 'Código de acesso confirmado no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	// a identidade no celular (spec de 17/11); o título neutro serve ao resultado que a leitura não conhece
	registrar_identidade: {
		titulo: 'Resultado da confirmação de identidade',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	// a identidade pela Didit (task 29, frente 4, até 17/11): os registros antigos seguem legíveis
	abrir_sessao_de_identidade: {
		titulo: 'Confirmação de identidade iniciada no app',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	aplicar_decisao_da_identidade: {
		titulo: 'Resultado da confirmação de identidade',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	renovar_sessao: { titulo: 'Sessão do app renovada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	// o "Sair" do app (task 31)
	encerrar_sessao: { titulo: 'Cliente saiu do app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	editar_contato_do_cliente: { titulo: 'Contato do cliente editado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	cadastrar_cliente: { titulo: 'Cliente cadastrado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	declarar_renda: { titulo: 'Renda declarada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	declarar_estado_civil: { titulo: 'Estado civil declarado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	// a renda que o próprio cliente declarou no app (task 29, frente 4)
	informar_renda: { titulo: 'Renda informada no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	enviar_para_analise: {
		titulo: 'Documentos mandados para a pré-aprovação no app',
		tipo: 'DOCUMENTO_ANEXADO',
	},
	// a pré-análise órfã que o Gerente deu a um correspondente (task 106.5, E-3b); os `dados.preAnalise` dizem a quem
	atribuir_pre_analise: { titulo: 'Pré-análise atribuída pelo Gerente', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	recusar_pre_aprovacao: { titulo: 'Pré-aprovação recusada', tipo: 'ACESSO_NEGADO' },
	// a revisão do corretor na pré-aprovação do app: conferir não aprova (o correspondente aprova depois, #297)
	conferir_documento_da_pre_aprovacao: {
		titulo: 'Documento conferido na pré-aprovação',
		tipo: 'DOCUMENTO_ANEXADO',
	},
	devolver_documento_da_pre_aprovacao: {
		titulo: 'Documento devolvido na pré-aprovação',
		tipo: 'ACESSO_NEGADO',
	},
	criar_conta: { titulo: 'Conta criada no app', tipo: 'TROCA_APROVADA' },
	// o neutro é o repetido (nada gravado); a gravação ganha o título em `leituraDaAcao`
	contato_informado: {
		titulo: 'Dados de contato conferidos no app (nada mudou)',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	liberar_pre_aprovacao_recusada: { titulo: 'Conta liberada depois da recusa', tipo: 'TROCA_APROVADA' },
	iniciar_jornada: { titulo: 'Jornada iniciada no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	// o passo do app depois do CPF (task 58); o título da liberação depende dos dados (`leituraDaAcao`)
	liberar_jornada_sem_consulta: { titulo: 'Passo do app depois do CPF', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	abrir_lead: { titulo: 'Lead aberto', tipo: 'LEAD_LIBERADO' },
	// a página de captura (task 60): o lead antes do CPF
	capturar_lead: { titulo: 'Lead recebido pela página de captura', tipo: 'LEAD_LIBERADO' },
	cadastrar_lead_pelo_hub: { titulo: 'Lead cadastrado', tipo: 'LEAD_LIBERADO' },
	registrar_contato: { titulo: 'Contato registrado', tipo: 'LEAD_LIBERADO' },
	liberar_continuacao: { titulo: 'Lead liberado manualmente', tipo: 'LEAD_LIBERADO' },
	encerrar_sem_possibilidade: { titulo: 'Lead encerrado sem possibilidade', tipo: 'ACESSO_NEGADO' },
	apagar_lead_sem_contato: { titulo: 'Lead apagado depois de 12 meses sem contato', tipo: 'ACESSO_NEGADO' },
	// o envio do lead, com aceite em 5 minutos (task 63); o destino pode ser outra gerente (task 118)
	enviar_lead: { titulo: 'Lead enviado para aceite', tipo: 'LEAD_LIBERADO' },
	aceitar_lead: { titulo: 'Lead aceito', tipo: 'LEAD_LIBERADO' },
	recusar_lead: { titulo: 'Lead recusado', tipo: 'ACESSO_NEGADO' },
	// a distribuição automática dos leads (08/12/2026, refeita em 21/12)
	definir_pausa_na_distribuicao: {
		titulo: 'Pausa na distribuição de leads',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	pausar_por_falta_de_resposta: { titulo: 'Saiu da distribuição por não responder', tipo: 'ACESSO_NEGADO' },
	enviar_lead_pela_distribuicao: {
		titulo: 'Lead enviado pela distribuição automática',
		tipo: 'LEAD_LIBERADO',
	},
	devolver_lead_a_gerente: { titulo: 'Lead devolvido à gerente pela distribuição', tipo: 'ACESSO_NEGADO' },
	cobrar_primeiro_contato: { titulo: 'Primeiro contato cobrado do corretor', tipo: 'LEAD_LIBERADO' },
	avisar_gerente_sem_contato: { titulo: 'Gerente avisada: lead aceito sem contato', tipo: 'LEAD_LIBERADO' },
	// a triagem do lead (task 62)
	triar_lead: { titulo: 'Lead triado', tipo: 'LEAD_LIBERADO' },
	vincular_lead: { titulo: 'Lead da captura vinculado ao cliente', tipo: 'LEAD_LIBERADO' },
	delegar_triagem: { titulo: 'Triagem delegada ao correspondente', tipo: 'LEAD_LIBERADO' },
	retomar_triagem: { titulo: 'Triagem retomada pelo Gerente', tipo: 'LEAD_LIBERADO' },
	// o follow-up mensal (task 71)
	registrar_contato_do_follow_up: { titulo: 'Contato do follow-up registrado', tipo: 'LEAD_LIBERADO' },
	avisar_follow_up_do_dia: { titulo: 'Follow-up do dia avisado', tipo: 'LEAD_LIBERADO' },
	consultar_credito: { titulo: 'Crédito consultado', tipo: 'LEAD_LIBERADO' },
	aplicar_resultado_de_credito: { titulo: 'Resultado do crédito aplicado', tipo: 'LEAD_LIBERADO' },
	registrar_interesse: { titulo: 'Interesse registrado pelo cliente', tipo: 'NEGOCIACAO_INICIADA' },
	registrar_interesse_do_corretor: {
		titulo: 'Interesse registrado pelo corretor',
		tipo: 'NEGOCIACAO_INICIADA',
	},
	avancar_interesse: { titulo: 'Interesse atualizado', tipo: 'NEGOCIACAO_INICIADA' },
	encerrar_interesse: { titulo: 'Interesse encerrado', tipo: 'ACESSO_NEGADO' },
	abrir_negociacao_direta: { titulo: 'Negociação aberta direto', tipo: 'NEGOCIACAO_INICIADA' },
	iniciar_negociacao: { titulo: 'Negociação iniciada', tipo: 'NEGOCIACAO_INICIADA' },
	avancar_etapa: { titulo: 'Etapa da negociação avançada', tipo: 'NEGOCIACAO_INICIADA' },
	/** Task 67: a anotação na linha do tempo. O texto não vai à auditoria; a linha diz só que houve. */
	anotar_etapa: { titulo: 'Etapa personalizada anotada', tipo: 'NEGOCIACAO_INICIADA' },
	trocar_unidade: { titulo: 'Unidade trocada pelo corretor', tipo: 'TROCA_APROVADA' },
	cancelar_negociacao: { titulo: 'Negociação cancelada', tipo: 'ACESSO_NEGADO' },
	// o "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12); a volta troca o título
	forcar_etapa: { titulo: 'Etapa avançada pela gerente', tipo: 'NEGOCIACAO_INICIADA' },
	avisar_desistencia: { titulo: 'Aviso de desistência ao Gerente', tipo: 'ACESSO_NEGADO' },
	/** Task 35: o Gerente manteve a venda depois do aviso. */
	manter_venda: { titulo: 'Venda mantida pelo Gerente', tipo: 'TROCA_APROVADA' },
	sinalizar_documentacao_anexada: {
		titulo: 'Documentação anexada pelo corretor',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	sinalizar_cliente_sem_contato: { titulo: 'Cliente sem contato sinalizado', tipo: 'LEAD_LIBERADO' },
	sinalizar_processo_parado: { titulo: 'Processo parado sinalizado', tipo: 'RETORNO_CAIXA' },
	redistribuir_processos: { titulo: 'Processos redistribuídos', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	transferir_carteira: { titulo: 'Carteira transferida', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	convidar_usuario: { titulo: 'Usuário convidado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	reenviar_convite: { titulo: 'Convite reenviado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	desativar_usuario: { titulo: 'Acesso desativado', tipo: 'ACESSO_NEGADO' },
	editar_unidade: { titulo: 'Unidade editada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	bloquear_unidade: { titulo: 'Unidade bloqueada', tipo: 'ACESSO_NEGADO' },
	liberar_unidade: { titulo: 'Unidade desbloqueada', tipo: 'TROCA_APROVADA' },
	agendar_visita: { titulo: 'Visita agendada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	reagendar_visita: { titulo: 'Visita reagendada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	cancelar_visita: { titulo: 'Visita cancelada', tipo: 'ACESSO_NEGADO' },
	registrar_desfecho_da_visita: { titulo: 'Desfecho da visita registrado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	mudar_chave_da_duda: { titulo: 'Duda ligada ou desligada no Direct', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	resolver_chamado_da_duda: { titulo: 'Conversa da Duda resolvida', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	editar_regras_operacionais: { titulo: 'Regras operacionais alteradas', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	// a meta de vendas do corretor no mês (task 73)
	definir_meta: { titulo: 'Meta de vendas definida', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	iniciar_pdf_da_simulacao: { titulo: 'Envio do PDF da simulação iniciado', tipo: 'DOCUMENTO_ANEXADO' },
	// equipe e estoque
	aceitar_convite: { titulo: 'Convite aceito', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	editar_permissoes: { titulo: 'Permissões alteradas', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	definir_disponibilidade: { titulo: 'Disponibilidade alterada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	// o próprio WhatsApp, pelo "Meu perfil" (task 92); o número não vai no evento
	definir_meu_whatsapp: { titulo: 'WhatsApp do perfil alterado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	criar_empreendimento: { titulo: 'Empreendimento cadastrado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	editar_empreendimento: { titulo: 'Empreendimento editado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	publicar_empreendimento: { titulo: 'Empreendimento publicado', tipo: 'TROCA_APROVADA' },
	ocultar_empreendimento: { titulo: 'Empreendimento ocultado', tipo: 'ACESSO_NEGADO' },
	criar_unidade: { titulo: 'Unidade cadastrada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	// avisos e app
	marcar_notificacao_como_lida: { titulo: 'Notificação lida', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	marcar_todas_como_lidas: { titulo: 'Notificações marcadas como lidas', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	editar_preferencias_de_notificacao: {
		titulo: 'Alertas por e-mail alterados',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	receber_mensagem: { titulo: 'Mensagem recebida no Instagram', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	conversar_no_chat: { titulo: 'Mensagem recebida no chat', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	enviar_mensagem: { titulo: 'Envio de resposta da Duda no Instagram', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	responder: { titulo: 'Rodada da Duda', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	apagar_mensagens_antigas: {
		titulo: 'Mensagens da Duda apagadas no prazo',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	entregar_lead: { titulo: 'Lead entregue pela Duda', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	registrar_dispositivo: { titulo: 'Celular registrado no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	remover_dispositivo: { titulo: 'Celular removido do app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	enviar_lembrete_de_visita: { titulo: 'Lembrete da visita enviado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	// pedidos do titular (A15, A16)
	registrar_pedido_titular: { titulo: 'Pedido do titular registrado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	confirmar_identidade_do_titular: {
		titulo: 'Identidade do titular confirmada',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	iniciar_analise_do_pedido: {
		titulo: 'Análise do pedido do titular iniciada',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	pausar_pedido_titular: { titulo: 'Prazo do pedido do titular pausado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	retomar_pedido_titular: { titulo: 'Prazo do pedido do titular retomado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	registrar_dispositivo_da_equipe: {
		titulo: 'Aparelho da equipe registrado',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	remover_dispositivo_da_equipe: { titulo: 'Aparelho da equipe removido', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	pedir_eliminacao_da_conta: { titulo: 'Exclusão de conta pedida no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	acolher_pedido_do_app: { titulo: 'Pedido de exclusão do app acolhido', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	comentar_pedido_titular: { titulo: 'Comentário no pedido do titular', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	corrigir_dados_do_titular: { titulo: 'Dados do titular corrigidos', tipo: 'TROCA_APROVADA' },
	responder_pedido_titular: { titulo: 'Pedido do titular respondido', tipo: 'TROCA_APROVADA' },
	recusar_pedido_titular: { titulo: 'Pedido do titular recusado', tipo: 'ACESSO_NEGADO' },
	reenviar_resposta_ao_titular: { titulo: 'Resposta ao titular reenviada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	gerar_copia_do_titular: { titulo: 'Cópia dos dados gerada', tipo: 'DOCUMENTO_ANEXADO' },
	reenviar_link_da_copia: { titulo: 'Links da cópia reenviados', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	registrar_link_copiado: { titulo: 'Links da cópia copiados', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	expirar_copia_do_titular: { titulo: 'Cópia dos dados apagada no prazo', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
}

/** O resultado da identidade no celular (spec de 17/11) como a trilha o diz; as notas ficam no dado auditado. */
const LEITURA_DO_CELULAR: Record<string, { titulo: string; tipo: TipoEventoAuditoria }> = {
	CONFIRMADO: { titulo: 'Identidade confirmada no celular', tipo: 'TROCA_APROVADA' },
	ROSTO_NAO_CONFIRMADO: { titulo: 'Rosto não confirmado no celular', tipo: 'ACESSO_NEGADO' },
	DOCUMENTO_NAO_CONFIRMADO: { titulo: 'Documento da identidade não guardado', tipo: 'ACESSO_NEGADO' },
}

/** O resultado da Didit como a trilha o diz; o rosto ou o documento recusados não contam o motivo de risco. */
const LEITURA_DA_IDENTIDADE: Record<string, { titulo: string; tipo: TipoEventoAuditoria }> = {
	CONFIRMADO: { titulo: 'Identidade confirmada no app', tipo: 'TROCA_APROVADA' },
	ROSTO_NAO_CONFIRMADO: { titulo: 'Identidade não confirmada no app (rosto)', tipo: 'ACESSO_NEGADO' },
	DOCUMENTO_NAO_CONFIRMADO: { titulo: 'Identidade não confirmada no app (documento)', tipo: 'ACESSO_NEGADO' },
	EXPIRADA: { titulo: 'Confirmação de identidade expirada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
}

export function leituraDaAcao(
	acao: string,
	dados: Record<string, unknown> = {},
): { titulo: string; tipo: TipoEventoAuditoria } {
	const leitura = LEITURA_DA_ACAO[acao] ?? {
		titulo: acao.replace(/_/g, ' '),
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	}
	// só a saída de CPF_INFORMADO é a liberação; o resto é o passo sem mudança (review da #177)
	if (acao === 'liberar_jornada_sem_consulta' && dados.de === 'CPF_INFORMADO' && dados.para !== dados.de)
		return { ...leitura, titulo: 'Jornada liberada no app' }
	// o Gerente que se escolhe no "Enviar lead" assume o lead na hora, sem aceite (task 118)
	if (acao === 'enviar_lead' && dados.aceitoNaHora === true)
		return { ...leitura, titulo: 'Lead assumido pelo Gerente' }
	// desde a task 29, frente 3, a jornada nasce na verificação do código, e não há mais `iniciar_jornada`
	if (acao === 'verificar_codigo' && dados.jornadaIniciada === true)
		return { ...leitura, titulo: 'Jornada iniciada no app' }
	if (acao === 'registrar_identidade') return LEITURA_DO_CELULAR[String(dados.resultado)] ?? leitura
	// a decisão da Didit (task 29, frente 4); a repetida (o aviso e a consulta juntos) fica com o título neutro
	if (acao === 'aplicar_decisao_da_identidade' && dados.repetida !== true) {
		const leituraDoResultado = LEITURA_DA_IDENTIDADE[String(dados.resultado)]
		if (leituraDoResultado) return leituraDoResultado
	}
	if (acao === 'forcar_etapa' && dados.direcao === 'VOLTAR')
		return { titulo: 'Etapa voltada pela gerente', tipo: 'ACESSO_NEGADO' }
	// o contato que o app gravou; o repetido (já completo, nada gravado) fica com o título neutro e sem tipo de troca
	if (acao === 'contato_informado' && dados.repetida !== true)
		return { titulo: 'Contato completado no app', tipo: 'TROCA_APROVADA' }
	return leitura
}

/** Os prazos da G05, como a tela os nomeia, para a linha de `editar_regras_operacionais`. */
const NOME_DO_PRAZO: Record<string, string> = {
	leadSemContatoDias: 'lead sem contato',
	processoParadoDias: 'processo parado',
	clienteSemContatoDias: 'cliente sem contato',
	acessoAposFimDias: 'acesso do corretor após o fim',
	limiteDeArquivoMb: 'tamanho máximo por arquivo',
	comissaoPercentual: 'comissão sobre o VGV',
}

/** A unidade de cada valor da G05: os prazos são dias; o tamanho por arquivo, MB. */
const unidadeDe = (campo: string) => (campo === 'limiteDeArquivoMb' ? 'MB' : 'dias')

/** O percentual da comissão como a A12 o diz (task 70): "5,5%", ou "sem percentual" quando nulo. */
const percentualNaTrilha = (valor: unknown) =>
	typeof valor === 'string' ? percentual(valor) : 'sem percentual'

/**
 * "processo parado 10 → 14 dias": só o que mudou, como a auditoria grava. O percentual da comissão
 * é texto decimal, e não número de dias: "comissão sobre o VGV 5% → 5,5%".
 */
/** Task 73: "meta de outubro de 2026: 4 → 6 vendas"; nulo é sem meta. */
function mudancaDaMeta(dados: Record<string, unknown>): string | undefined {
	if (typeof dados.mes !== 'string') return undefined
	const lado = (v: unknown) => (typeof v === 'number' ? v : null)
	const de = lado(dados.de)
	const para = lado(dados.para)
	const vendas = (n: number) => `${n} ${n === 1 ? 'venda' : 'vendas'}`
	const mudanca =
		de !== null && para !== null
			? `${de} → ${vendas(para)}`
			: `${de === null ? 'sem meta' : vendas(de)} → ${para === null ? 'sem meta' : vendas(para)}`
	return `meta de ${rotuloDoMes(dados.mes)}: ${mudanca}`
}

function mudancaDasRegras(dados: Record<string, unknown>): string | undefined {
	const antes = dados.antes as Record<string, unknown> | undefined
	const depois = dados.depois as Record<string, unknown> | undefined
	if (!antes || !depois) return undefined
	return Object.keys(depois)
		.map(campo =>
			campo === 'comissaoPercentual'
				? `${NOME_DO_PRAZO[campo]} ${percentualNaTrilha(antes[campo])} → ${percentualNaTrilha(depois[campo])}`
				: `${NOME_DO_PRAZO[campo] ?? campo} ${antes[campo]} → ${depois[campo]} ${unidadeDe(campo)}`,
		)
		.join(', ')
}

/**
 * A venda que o contrato congelou (task 70): "VGV R$ 335.000 · comissão R$ 18.425 (5,5%)". Sem os
 * campos da comissão (o histórico do corretor, que a API manda sem eles: review da #188), só o VGV.
 */
function vendaDoContrato(dados: Record<string, unknown>): string | undefined {
	if (typeof dados.vgv !== 'string') return undefined
	if (!('comissao' in dados)) return `VGV ${dinheiro(dados.vgv)}`
	const comissao =
		typeof dados.comissao === 'string' && typeof dados.comissaoPercentual === 'string'
			? `comissão ${dinheiro(dados.comissao)} (${percentual(dados.comissaoPercentual)})`
			: 'sem comissão'
	return `VGV ${dinheiro(dados.vgv)} · ${comissao}`
}

/** "Ana → Bruno · 12 clientes": a carteira que mudou de mãos (fase 2B), sem outra leitura. */
function carteiraMovida(dados: Record<string, unknown>): string | undefined {
	if (typeof dados.origemNome !== 'string' || typeof dados.destinoNome !== 'string') return undefined
	const clientes = typeof dados.clientes === 'number' ? dados.clientes : 0
	// o lead da captura de que a origem era responsável (task 63); o evento de antes não tem
	const leads = typeof dados.leads === 'number' ? dados.leads : 0
	const daCaptura = leads > 0 ? ` · ${leads} ${leads === 1 ? 'lead da captura' : 'leads da captura'}` : ''
	return `${dados.origemNome} → ${dados.destinoNome} · ${clientes} ${clientes === 1 ? 'cliente' : 'clientes'}${daCaptura}`
}

/**
 * Para quem foi o trabalho de quem saiu: os processos do correspondente (anexo B, item 43) ou a
 * carteira do corretor. O correspondente não tem carteira, e a A12 dizia que tinha.
 */
function saidaComDestino(dados: Record<string, unknown>): string | undefined {
	if (typeof dados.destinoNome !== 'string') return undefined
	if (!Array.isArray(dados.processoIds)) return `carteira para ${dados.destinoNome}`
	const n = dados.processoIds.length
	return `${n} ${n === 1 ? 'processo' : 'processos'} para ${dados.destinoNome}`
}

/**
 * O "Redistribuir" de processos (task 26): quantos, de quem e para quem, pelos nomes da época que o evento
 * grava desde a review da #256. O evento de antes, só com ids, fica com o alvo genérico da entidade.
 */
function processosRedistribuidos(dados: Record<string, unknown>): string | undefined {
	if (typeof dados.destinoNome !== 'string' || !Array.isArray(dados.processoIds)) return undefined
	const n = dados.processoIds.length
	const quantos = `${n} ${n === 1 ? 'processo' : 'processos'}`
	return typeof dados.origemNome === 'string'
		? `${dados.origemNome} → ${dados.destinoNome} · ${quantos}`
		: `${quantos} para ${dados.destinoNome}`
}

/** A triagem (task 62): o resultado, quem triou quando foi delegada, e para quem foi delegada. */
function daTriagem(acao: string, dados: Record<string, unknown>): string | undefined {
	if (acao === 'triar_lead' && typeof dados.triagem === 'string') {
		const rotulo = rotuloDaTriagem(dados.triagem) as string
		return dados.delegada === true ? `${rotulo} · pelo correspondente` : rotulo
	}
	if (acao === 'delegar_triagem' && typeof dados.correspondenteNome === 'string')
		return `para ${dados.correspondenteNome}`
	return undefined
}

/** O vínculo do lead da captura ao cliente (task 75): o cliente nasceu, ou o lead se fundiu no que ele tinha. */
function doVinculo(dados: Record<string, unknown>): string | undefined {
	if (dados.fundido === true) return 'unido ao lead que o cliente já tinha'
	if (dados.clienteNovo === true) return 'cliente cadastrado pelo CPF'
	return undefined
}

/** O desfecho do contato do follow-up (`DesfechoDoContato`, na API; task 71). */
const DESFECHO_DO_CONTATO: Record<string, string> = {
	SEM_INTERESSE: 'encerrado · sem interesse',
	RETOMOU: 'encerrado · o cliente vai retomar',
}

/**
 * O follow-up mensal (task 71): o que o contato deixou (o próximo, ou o fim), o dia avisado pela rotina,
 * e o follow-up que a análise de crédito e o cancelamento pela parcela agendaram.
 */
function doFollowUp(acao: string, dados: Record<string, unknown>): string | undefined {
	if (acao === 'registrar_contato_do_follow_up') {
		if (typeof dados.proximoContatoEm === 'string')
			return `próximo contato em ${diaDoContato(dados.proximoContatoEm)}`
		if (typeof dados.desfecho === 'string')
			return DESFECHO_DO_CONTATO[dados.desfecho] ?? legivel(dados.desfecho)
		return undefined
	}
	if (acao === 'avisar_follow_up_do_dia' && typeof dados.proximoContatoEm === 'string')
		return `${dados.atrasado === true ? 'atrasado desde' : 'contato de'} ${diaDoContato(dados.proximoContatoEm)}`
	if (typeof dados.followUpId === 'string')
		return dados.followUpNovo === false ? 'o follow-up que já havia continua' : 'follow-up em 30 dias'
	return undefined
}

/** As pré-análises abertas do correspondente que saiu ou mudou de papel ficaram sem correspondente (task 106.5). */
function preAnalisesOrfas(dados: Record<string, unknown>): string | undefined {
	if (!Array.isArray(dados.preAnalisesOrfas) || dados.preAnalisesOrfas.length === 0) return undefined
	const n = dados.preAnalisesOrfas.length
	return `${n} ${n === 1 ? 'pré-análise ficou' : 'pré-análises ficaram'} sem correspondente`
}

/** O correspondente que saiu ou mudou de papel devolveu ao Gerente a triagem delegada (task 62). */
function triagensDevolvidas(dados: Record<string, unknown>): string | undefined {
	if (!Array.isArray(dados.triagensDevolvidas) || dados.triagensDevolvidas.length === 0) return undefined
	const n = dados.triagensDevolvidas.length
	return `${n} ${n === 1 ? 'triagem voltou' : 'triagens voltaram'} ao Gerente`
}

/** O que a edição de unidade mudou, pelo nome do campo na A10 (anexo B, item 41). */
const CAMPO_DA_UNIDADE: Record<string, string> = {
	bloco: 'bloco',
	numero: 'número',
	andar: 'andar',
	planta: 'planta',
	quartos: 'quartos',
	metragem: 'metragem',
	valor: 'valor',
}

function valorDoCampo(campo: string, v: unknown): string {
	if (campo === 'valor') return dinheiro(String(v))
	if (campo === 'metragem') return Number(v).toLocaleString('pt-BR')
	return String(v)
}

/** "valor R$ 210.000 → R$ 250.000, metragem 48 → 48,5 m²"; o empreendimento, sem o id cru. */
function edicaoDaUnidade(dados: Record<string, unknown>): string | undefined {
	const alteracoes = dados.alteracoes as Record<string, { de: unknown; para: unknown }> | undefined
	if (!alteracoes) return undefined
	const partes = Object.entries(alteracoes).map(([campo, { de, para }]) => {
		const nome = CAMPO_DA_UNIDADE[campo]
		if (!nome) return 'empreendimento trocado'
		const unidade = campo === 'metragem' ? ' m²' : ''
		return `${nome} ${valorDoCampo(campo, de)} → ${valorDoCampo(campo, para)}${unidade}`
	})
	return partes.length ? partes.join(', ') : undefined
}

/**
 * Os estados que o minúsculo sem sublinhado escreve sem acento. O resto (`CONTATO_REALIZADO`,
 * `BLOQUEADA`) já se lê bem assim.
 */
const COM_ACENTO: Record<string, string> = {
	DISPONIVEL: 'disponível',
	EM_NEGOCIACAO: 'em negociação',
	EM_AVALIACAO: 'em avaliação',
	NAO_COMPARECEU: 'não compareceu',
	NAO_SELECIONADO: 'não selecionado',
}

/** "CONTATO_REALIZADO" → "contato realizado": um estado sem rótulo próprio, lido. */
const legivel = (valor: string) => COM_ACENTO[valor] ?? valor.toLowerCase().replace(/_/g, ' ')

/**
 * A `EtapaNegociacao` da API pela chave de `SITUACAO_NEGOCIACAO`: as duas que mudam de nome. O
 * rótulo é o longo do cabeçalho ("Financiamento em andamento"), porque a linha tem espaço.
 */
const SITUACAO_DA_ETAPA: Record<string, SituacaoNegociacao> = {
	FINANCIAMENTO_EM_ANDAMENTO: 'FINANCIAMENTO',
	IMOVEL_ENTREGUE: 'ENTREGUE',
}

function etapaDaNegociacao(etapa: string): string | undefined {
	const chave = SITUACAO_DA_ETAPA[etapa] ?? etapa
	const selo = SITUACAO_NEGOCIACAO[chave as SituacaoNegociacao]
	return selo ? rotuloNoCabecalho(chave, selo).rotulo : undefined
}

/**
 * Um valor de etapa ou estado, pelo rótulo das telas: a etapa bancária no processo, a etapa da
 * negociação na negociação, o papel na pessoa. Sem rótulo, o estado lido.
 */
function rotuloDoValor(entidade: string, valor: string): string {
	if (entidade === 'processo_caixa' && valor in ETAPA_BANCARIA)
		return ETAPA_BANCARIA[valor as EtapaBancaria].rotulo
	if (entidade === 'negociacao') return etapaDaNegociacao(valor) ?? legivel(valor)
	if (entidade === 'financeiro')
		return Object.hasOwn(ETAPA_DO_FINANCEIRO, valor)
			? ETAPA_DO_FINANCEIRO[valor as EtapaDoFinanceiro].rotulo
			: legivel(valor)
	if (entidade === 'usuario' && ehPapelConhecido(valor)) return papelLegivel(valor)
	// o estado civil declarado (task 105), com o rótulo da A14: "uniao estavel" saía sem acento
	if (entidade === 'cliente' && ehEstadoCivil(valor)) return rotuloDoEstadoCivil(valor) ?? legivel(valor)
	return legivel(valor)
}

/** A forma do pagamento (`FormaDePagamento`, na API), no fim da linha: "por transferência". */
const FORMA_DE_PAGAMENTO: Record<string, string> = {
	PIX: 'por Pix',
	TRANSFERENCIA: 'por transferência',
	BOLETO: 'por boleto',
	CHEQUE: 'por cheque',
}

/** As opções da C07 (`FinalidadeDownload`, na API). O banco não é sempre a Caixa. */
const FINALIDADE: Record<string, string> = {
	ENVIAR_CAIXA: 'para enviar ao banco',
	ANEXAR_EXIGENCIA: 'para anexar a uma exigência',
	OUTRO: 'para outra finalidade',
}

/**
 * O motivo da linha. No pedido do titular ele é o `MotivoRecusa` da API, e sai com o rótulo da A16
 * ("PROCESSO_NA_CAIXA" era o "Caixa" cru que sobrava); nas outras ações é texto livre de quem agiu.
 */
function motivoDoEvento(entidade: string, motivo: string): string {
	if (entidade === 'pedido_titular' && Object.hasOwn(MOTIVO_DE_RECUSA, motivo))
		return MOTIVO_DE_RECUSA[motivo as keyof typeof MOTIVO_DE_RECUSA]
	// no follow-up (task 71), o motivo é o `MotivoDoFollowUp`, não texto de quem agiu
	if (entidade === 'follow_up') return inicialMinuscula(motivoDoFollowUp(motivo).rotulo)
	return motivo
}

/**
 * O nome de cada entidade da trilha, para a linha que não tem mais nada a dizer. A `entidade` crua
 * ("processo_caixa") não vai para a tela; a que ainda não está aqui sai sem complemento.
 */
const NOME_DA_ENTIDADE: Record<string, string> = {
	cliente: 'cliente',
	consulta_serasa: 'consulta de crédito',
	convite: 'convite',
	dispositivo: 'dispositivo',
	documento: 'documento',
	empreendimento: 'empreendimento',
	financeiro: 'financeiro',
	follow_up: 'follow-up',
	interesse: 'interesse',
	jornada: 'jornada no app',
	lead: 'lead',
	negociacao: 'negociação',
	notificacao: 'notificação',
	pedido_titular: 'pedido do titular',
	pre_analise: 'pré-análise',
	processo_caixa: 'financiamento',
	prova_de_vida: 'confirmação de identidade',
	regra_operacional: 'regras operacionais',
	chave_da_duda: 'Duda',
	simulacao: 'simulação',
	solicitacao: 'solicitação',
	unidade: 'unidade',
	usuario: 'usuário',
	visita: 'visita',
}

export interface EventoParaLer {
	acao: string
	entidade: string
	/** A A12 diz o cliente; nas abas do cliente e da negociação ele já é o assunto. */
	cliente?: string | null
	dados: Record<string, unknown>
}

/**
 * O que o forçar da gerente fez além de mudar a etapa (21/12): as etapas puladas, feitas por fora, o que a volta
 * desfez e a segunda leva conferida por fora.
 */
function doForcar(dados: Record<string, unknown>): string | undefined {
	const puladas = Array.isArray(dados.puladas) ? dados.puladas.length : 0
	const desfeitos = Array.isArray(dados.desfeitos) ? dados.desfeitos.length : 0
	const partes = [
		puladas && dados.direcao !== 'VOLTAR'
			? `${puladas} ${puladas === 1 ? 'etapa feita' : 'etapas feitas'} por fora`
			: undefined,
		desfeitos ? `${desfeitos} ${desfeitos === 1 ? 'marco desfeito' : 'marcos desfeitos'}` : undefined,
		dados.semSegundaLeva === true ? 'documentos conferidos por fora' : undefined,
	].filter(Boolean)
	return partes.length ? partes.join(' · ') : undefined
}

/** O complemento da linha: sobre quem e sobre o quê o evento foi. */
export function alvoDoEvento(evento: EventoParaLer): string {
	const dados = evento.dados as Record<string, string | undefined>
	const texto = (valor: unknown) => (typeof valor === 'string' ? valor : undefined)
	const valor = (v: string) => rotuloDoValor(evento.entidade, v)
	const partes = [
		evento.acao === 'transferir_carteira' ? carteiraMovida(evento.dados) : undefined,
		evento.acao === 'desativar_usuario' ? saidaComDestino(evento.dados) : undefined,
		evento.acao === 'redistribuir_processos' ? processosRedistribuidos(evento.dados) : undefined,
		evento.acao === 'enviar_lead' && texto(dados.corretorNome) && evento.dados.aceitoNaHora !== true
			? `para ${dados.corretorNome}`
			: undefined,
		evento.acao === 'editar_unidade' && dados.bloco && dados.numero
			? `unidade ${dados.numero} do bloco ${dados.bloco}`
			: undefined,
		evento.cliente,
		daTriagem(evento.acao, evento.dados),
		evento.acao === 'vincular_lead' ? doVinculo(evento.dados) : undefined,
		evento.acao === 'editar_regras_operacionais' ? mudancaDasRegras(evento.dados) : undefined,
		evento.acao === 'definir_meta' ? mudancaDaMeta(evento.dados) : undefined,
		// só a inicial desce: a sigla fica ("RG, CPF", "FGTS"), desde o rótulo da task 56
		dados.tipo && NOME_DO_DOCUMENTO[dados.tipo] ? inicialMinuscula(NOME_DO_DOCUMENTO[dados.tipo]) : undefined,
		texto(dados.motivo) ? motivoDoEvento(evento.entidade, dados.motivo as string) : undefined,
		texto(dados.de) && texto(dados.para)
			? `${valor(dados.de as string)} → ${valor(dados.para as string)}`
			: texto(dados.para)
				? `para ${valor(dados.para as string)}`
				: undefined,
		evento.acao === 'avancar_etapa' ? vendaDoContrato(evento.dados) : undefined,
		texto(dados.estado) ? valor(dados.estado as string) : undefined,
		// no forçar, a etapa do processo é o próprio destino, que o "de → para" já disse
		texto(dados.etapa) && evento.acao !== 'forcar_etapa' ? valor(dados.etapa as string) : undefined,
		evento.acao === 'forcar_etapa' ? doForcar(evento.dados) : undefined,
		evento.acao === 'editar_unidade' ? edicaoDaUnidade(evento.dados) : undefined,
		evento.entidade === 'financeiro' && texto(dados.valor) ? dinheiro(dados.valor as string) : undefined,
		evento.entidade === 'financeiro' && texto(dados.forma)
			? (FORMA_DE_PAGAMENTO[dados.forma as string] ?? legivel(dados.forma as string))
			: undefined,
		dados.finalidade ? (FINALIDADE[dados.finalidade] ?? 'para outra finalidade') : undefined,
		triagensDevolvidas(evento.dados),
		preAnalisesOrfas(evento.dados),
		doFollowUp(evento.acao, evento.dados),
		// task 118: o registro da gerente em cliente sem corretor o deixou com ela
		(evento.acao === 'iniciar_negociacao' || evento.acao === 'registrar_interesse_do_corretor') &&
		evento.dados.clienteAssumido === true
			? 'o cliente passou a ser de quem registrou'
			: undefined,
	].filter(Boolean)
	return partes.length ? partes.join(' · ') : (NOME_DA_ENTIDADE[evento.entidade] ?? '')
}

/** Quem agiu: a pessoa, com o papel legível; sem pessoa, o cliente pelo app ou o sistema. */
export function autorDoEvento(evento: {
	autor: string | null
	papel: string | null
	autorTipo?: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
	acao?: string
}): { nome: string; perfil: string | null } {
	if (evento.autor) return { nome: evento.autor, perfil: evento.papel ? papelLegivel(evento.papel) : null }
	if (evento.autorTipo === 'CLIENTE') return { nome: 'Cliente', perfil: 'pelo app' }
	// os passos que a rotina da distribuição dá (21/12): quem lê vê de onde veio, e não um "Sistema" genérico
	if (evento.acao && ACOES_DA_DISTRIBUICAO.has(evento.acao))
		return { nome: 'Distribuição automática', perfil: null }
	return { nome: 'Sistema', perfil: null }
}

/** As ações que a rotina da distribuição automática registra (autor `SISTEMA`, na API). */
const ACOES_DA_DISTRIBUICAO: ReadonlySet<string> = new Set([
	'enviar_lead_pela_distribuicao',
	'devolver_lead_a_gerente',
	'cobrar_primeiro_contato',
	'avisar_gerente_sem_contato',
	'pausar_por_falta_de_resposta',
])

/**
 * Os rótulos das chaves de `dados` que a trilha mais grava (`shared/auditoria/acoes.ts`, na API). A chave
 * que não está aqui sai com o nome cru (decisão de 12/10): esconder seria perder o que a trilha guardou.
 */
const ROTULO_DO_DADO: Record<string, string> = {
	motivo: 'Motivo',
	de: 'De',
	para: 'Para',
	etapa: 'Etapa',
	estado: 'Estado',
	situacao: 'Situação',
	resultado: 'Resultado',
	tipo: 'Tipo',
	finalidade: 'Finalidade',
	descricao: 'Descrição',
	protocolo: 'Protocolo',
	banco: 'Banco',
	valor: 'Valor',
	forma: 'Forma',
	ativo: 'Ativo',
	papel: 'Papel',
	destinoId: 'Destino (id)',
	destinoNome: 'Destino',
	origemId: 'Origem (id)',
	origemNome: 'Origem',
	corretorId: 'Corretor (id)',
	corretorNome: 'Corretor',
	correspondenteId: 'Correspondente (id)',
	processoId: 'Processo (id)',
	processoIds: 'Processos (ids)',
	leadId: 'Lead (id)',
	// task 118: o Gerente que assume o lead (`enviar_lead`) e o cliente que o registro dele deixou com ele
	deId: 'De (id)',
	aceitoNaHora: 'Assumido na hora',
	clienteAssumido: 'Cliente assumido',
	clientes: 'Clientes',
	negociacoes: 'Negociações',
	interesses: 'Interesses',
	visitas: 'Visitas',
	leads: 'Leads',
	triagensDevolvidas: 'Triagens devolvidas',
	// task 106.5: quem tinha e quem ficou com o acesso da pré-análise, e as que a saída deixou sem correspondente
	preAnalise: 'Pré-análise',
	// o desfecho da pré-aprovação que a decisão do documento deu (aprovar/devolver_documento, E-12)
	desfecho: 'Desfecho',
	preAnalisesOrfas: 'Pré-análises sem correspondente (clientes)',
	consentimento: 'Consentimento',
	plataforma: 'Plataforma',
	expiraEm: 'Expira em',
	numero: 'Número',
	bloco: 'Bloco',
	depois: 'Depois',
	antes: 'Antes',
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODIGO = /^[A-Z][A-Z0-9_]*$/
/**
 * As chaves de `dados` que guardam código de lista fechada (etapa, estado, papel…), e só elas viram rótulo
 * (review da #257). Texto livre e identificador em maiúsculas (`protocolo: 'ABC123'`, `motivo: 'FGTS'`)
 * saem como a trilha gravou: o painel mostra o registro, não uma versão dele.
 */
const CHAVES_DE_CODIGO = new Set([
	'de',
	'para',
	'etapa',
	'etapas',
	'estado',
	'situacao',
	'resultado',
	'tipo',
	'finalidade',
	'papel',
	'forma',
	'triagem',
])
/** O banco do envio (task 33) pelo nome, como na C02. */
const NOME_DO_BANCO: Record<string, string> = Object.fromEntries(BANCOS.map(b => [b.valor, b.rotulo]))

export interface ParDoEvento {
	rotulo: string
	valor: string
	/** O id inteiro, quando o valor é ele encurtado. */
	inteiro?: string
}

const comInicialMaiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)

const curto = (id: string) => (UUID.test(id) ? `${id.slice(0, 8)}…` : id)
const idOuNulo = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/**
 * A troca da pré-análise (task 106.5, E-12): quem tinha e quem ficou com o acesso aos documentos do onboarding.
 * Os correspondentes vêm pelo id (a trilha não guarda o nome), encurtado, com o inteiro à parte.
 */
function trocaDaPreAnalise(valor: Record<string, unknown>): Omit<ParDoEvento, 'rotulo'> {
	if (valor.ficouOrfa === true) return { valor: 'ficou sem correspondente: o Gerente atribui' }
	const antes = idOuNulo(valor.correspondenteAntes)
	const depois = idOuNulo(valor.correspondenteDepois)
	if (antes === null && depois === null) return { valor: 'sem correspondente com acesso' }
	if (antes === depois) return { valor: `segue com ${curto(depois as string)}`, inteiro: depois as string }
	if (antes === null) return { valor: `acesso dado a ${curto(depois as string)}`, inteiro: depois as string }
	if (depois === null) return { valor: `acesso de ${curto(antes)} encerrado`, inteiro: antes }
	return { valor: `acesso passou de ${curto(antes)} para ${curto(depois)}`, inteiro: `${antes} → ${depois}` }
}

function valorDoDado(entidade: string, chave: string, valor: unknown): Omit<ParDoEvento, 'rotulo'> {
	if (valor === null || valor === undefined || valor === '') return { valor: '—' }
	if (chave === 'preAnalise' && typeof valor === 'object' && !Array.isArray(valor))
		return trocaDaPreAnalise(valor as Record<string, unknown>)
	if (typeof valor === 'boolean') return { valor: valor ? 'Sim' : 'Não' }
	if (typeof valor === 'number') return { valor: valor.toLocaleString('pt-BR') }
	if (valor instanceof Date) return { valor: dataHora(valor) }
	if (typeof valor === 'string') {
		if (UUID.test(valor)) return { valor: `${valor.slice(0, 8)}…`, inteiro: valor }
		if (chave === 'banco' && NOME_DO_BANCO[valor]) return { valor: NOME_DO_BANCO[valor] as string }
		if (CHAVES_DE_CODIGO.has(chave) && CODIGO.test(valor))
			return { valor: comInicialMaiuscula(rotuloDoValor(entidade, valor)) }
		return { valor }
	}
	if (Array.isArray(valor)) {
		const itens = valor.map(item => valorDoDado(entidade, chave, item))
		const inteiro = itens.some(i => i.inteiro) ? valor.map(String).join(', ') : undefined
		return { valor: itens.map(i => i.valor).join(', '), ...(inteiro ? { inteiro } : {}) }
	}
	return { valor: JSON.stringify(valor) }
}

/**
 * O painel do evento (A12.1, task 28): cada chave de `dados` vira um par rótulo/valor, na ordem gravada.
 * Só o que a trilha guardou, sem leitura nova.
 */
export function paresDoEvento(evento: { entidade: string; dados: Record<string, unknown> }): ParDoEvento[] {
	return Object.entries(evento.dados).map(([chave, valor]) => ({
		rotulo: ROTULO_DO_DADO[chave] ?? chave,
		...valorDoDado(evento.entidade, chave, valor),
	}))
}

/**
 * As telas que o Gerente abre por id: o registro do evento leva a elas (A12.1). Processo e documento ficam
 * de fora: a C02 e a C03 são só do correspondente (`ExigePapel`), e o Gerente cairia no "sem permissão"
 * (spec da 28, review da #257). O `rotasDoHub.test.ts` confere que a rota existe, não o papel.
 */
// o caminho inteiro, com o id: o teste de rotas (`rotasDoHub.test.ts`) confere cada um contra `app/`
const TELA_DA_ENTIDADE: Record<string, { rotulo: string; caminho: (id: string) => string }> = {
	cliente: { rotulo: 'Abrir o cliente', caminho: id => `/dwhub/clientes/${id}` },
	negociacao: { rotulo: 'Abrir a negociação', caminho: id => `/dwhub/negociacoes/${id}` },
	pedido_titular: { rotulo: 'Abrir o pedido do titular', caminho: id => `/dwhub/pedidos-do-titular/${id}` },
}

export function destinoDoEvento(evento: {
	entidade: string
	entidadeId: string
}): { rotulo: string; href: string } | null {
	const tela = TELA_DA_ENTIDADE[evento.entidade]
	if (!tela || !UUID.test(evento.entidadeId)) return null
	return { rotulo: tela.rotulo, href: tela.caminho(evento.entidadeId) }
}
