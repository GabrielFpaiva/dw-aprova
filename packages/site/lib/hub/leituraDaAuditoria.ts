import { NOME_DO_DOCUMENTO } from '@/components/hub/dono/conectadas/documentos'
import type { TipoEventoAuditoria } from '@/components/hub/ListaDeEventos'
import { papelLegivel } from '@/lib/papeis'

/**
 * Como cada ação auditada se lê na tela — na A12 e nas abas Histórico do cliente (D05, B16) e da
 * negociação (B08). A API manda a ação e os dados crus; o título e o tipo (que decide ícone e tom)
 * são apresentação. Ação fora desta tabela ainda aparece — com o nome da ação e o desenho neutro —,
 * porque a trilha não pode esconder evento.
 */
const LEITURA_DA_ACAO: Record<string, { titulo: string; tipo: TipoEventoAuditoria }> = {
	baixar_documento: { titulo: 'Documento baixado', tipo: 'DOCUMENTO_BAIXADO' },
	obter_documento: { titulo: 'Documento aberto', tipo: 'DOCUMENTO_BAIXADO' },
	abrir_arquivo_do_documento: { titulo: 'Documento aberto', tipo: 'DOCUMENTO_BAIXADO' },
	iniciar_anexo: { titulo: 'Envio de documento iniciado', tipo: 'DOCUMENTO_ANEXADO' },
	confirmar_anexo: { titulo: 'Documento anexado', tipo: 'DOCUMENTO_ANEXADO' },
	enviar_documento_do_onboarding: { titulo: 'Documento enviado pelo cliente', tipo: 'DOCUMENTO_ANEXADO' },
	confirmar_documento_do_onboarding: { titulo: 'Documento enviado pelo cliente', tipo: 'DOCUMENTO_ANEXADO' },
	aprovar_documento: { titulo: 'Documento aprovado', tipo: 'DOCUMENTO_ANEXADO' },
	devolver_documento: { titulo: 'Documento devolvido', tipo: 'ACESSO_NEGADO' },
	recolher_anexo_abandonado: { titulo: 'Envio abandonado recolhido', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	registrar_retorno: { titulo: 'Conformidade registrada', tipo: 'RETORNO_CAIXA' },
	registrar_envio_a_caixa: { titulo: 'Documentação enviada ao banco', tipo: 'RETORNO_CAIXA' },
	abrir_processo_caixa: { titulo: 'Processo de financiamento aberto', tipo: 'RETORNO_CAIXA' },
	avancar_etapa_bancaria: { titulo: 'Etapa do financiamento avançada', tipo: 'RETORNO_CAIXA' },
	registrar_simulacao: { titulo: 'Simulação cadastrada', tipo: 'RETORNO_CAIXA' },
	baixar_pdf_da_simulacao: { titulo: 'PDF da simulação aberto', tipo: 'DOCUMENTO_BAIXADO' },
	registrar_aceite_da_simulacao: { titulo: 'Cliente aceitou a simulação', tipo: 'TROCA_APROVADA' },
	resolver_pendencia: { titulo: 'Pendência do financiamento corrigida', tipo: 'RETORNO_CAIXA' },
	registrar_contrato_assinado: { titulo: 'Contrato assinado', tipo: 'TROCA_APROVADA' },
	aprovar_solicitacao: { titulo: 'Solicitação aprovada', tipo: 'TROCA_APROVADA' },
	recusar_solicitacao: { titulo: 'Solicitação recusada', tipo: 'ACESSO_NEGADO' },
	abrir_solicitacao: { titulo: 'Solicitação aberta', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	cancelar_solicitacao: { titulo: 'Solicitação cancelada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	identificar_cliente: { titulo: 'Cliente identificado no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	cadastrar_cliente: { titulo: 'Cliente cadastrado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	declarar_renda: { titulo: 'Renda declarada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	iniciar_jornada: { titulo: 'Jornada iniciada no app', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	abrir_lead: { titulo: 'Lead aberto', tipo: 'LEAD_LIBERADO' },
	registrar_contato: { titulo: 'Contato registrado', tipo: 'LEAD_LIBERADO' },
	liberar_continuacao: { titulo: 'Lead liberado manualmente', tipo: 'LEAD_LIBERADO' },
	encerrar_sem_possibilidade: { titulo: 'Lead encerrado sem possibilidade', tipo: 'ACESSO_NEGADO' },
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
	trocar_unidade: { titulo: 'Unidade trocada pelo corretor', tipo: 'TROCA_APROVADA' },
	cancelar_negociacao: { titulo: 'Negociação cancelada', tipo: 'ACESSO_NEGADO' },
	avisar_desistencia: { titulo: 'Aviso de desistência ao Dono', tipo: 'ACESSO_NEGADO' },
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
	bloquear_unidade: { titulo: 'Unidade bloqueada', tipo: 'ACESSO_NEGADO' },
	liberar_unidade: { titulo: 'Unidade desbloqueada', tipo: 'TROCA_APROVADA' },
	agendar_visita: { titulo: 'Visita agendada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	reagendar_visita: { titulo: 'Visita reagendada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	cancelar_visita: { titulo: 'Visita cancelada', tipo: 'ACESSO_NEGADO' },
	registrar_desfecho_da_visita: { titulo: 'Desfecho da visita registrado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	editar_regras_operacionais: { titulo: 'Regras operacionais alteradas', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
}

export function leituraDaAcao(acao: string): { titulo: string; tipo: TipoEventoAuditoria } {
	return LEITURA_DA_ACAO[acao] ?? { titulo: acao.replace(/_/g, ' '), tipo: 'CORRESPONDENTE_ATRIBUIDO' }
}

/** Os prazos da G05, como a tela os nomeia, para a linha de `editar_regras_operacionais`. */
const NOME_DO_PRAZO: Record<string, string> = {
	leadSemContatoDias: 'lead sem contato',
	processoParadoDias: 'processo parado',
	clienteSemContatoDias: 'cliente sem contato',
	acessoAposFimDias: 'acesso do corretor após o fim',
	limiteDeArquivoMb: 'tamanho máximo por arquivo',
}

/** A unidade de cada valor da G05: os prazos são dias; o tamanho por arquivo, MB. */
const unidadeDe = (campo: string) => (campo === 'limiteDeArquivoMb' ? 'MB' : 'dias')

/** "processo parado 10 → 14 dias": só o que mudou, como a auditoria grava. */
function mudancaDasRegras(dados: Record<string, unknown>): string | undefined {
	const antes = dados.antes as Record<string, number> | undefined
	const depois = dados.depois as Record<string, number> | undefined
	if (!antes || !depois) return undefined
	return Object.keys(depois)
		.map(campo => `${NOME_DO_PRAZO[campo] ?? campo} ${antes[campo]} → ${depois[campo]} ${unidadeDe(campo)}`)
		.join(', ')
}

/** "Ana → Bruno · 12 clientes": a carteira que mudou de mãos (fase 2B), sem outra leitura. */
function carteiraMovida(dados: Record<string, unknown>): string | undefined {
	if (typeof dados.origemNome !== 'string' || typeof dados.destinoNome !== 'string') return undefined
	const clientes = typeof dados.clientes === 'number' ? dados.clientes : 0
	return `${dados.origemNome} → ${dados.destinoNome} · ${clientes} ${clientes === 1 ? 'cliente' : 'clientes'}`
}

/** "FINANCIAMENTO_EM_ANDAMENTO" → "financiamento em andamento": o estado cru, lido. */
const legivel = (valor: string) => valor.toLowerCase().replace(/_/g, ' ')

export interface EventoParaLer {
	acao: string
	entidade: string
	/** A A12 diz o cliente; nas abas do cliente e da negociação ele já é o assunto. */
	cliente?: string | null
	dados: Record<string, unknown>
}

/** O complemento da linha: sobre quem e sobre o quê o evento foi. */
export function alvoDoEvento(evento: EventoParaLer): string {
	const dados = evento.dados as Record<string, string | undefined>
	const texto = (valor: unknown) => (typeof valor === 'string' ? valor : undefined)
	const partes = [
		evento.acao === 'transferir_carteira' ? carteiraMovida(evento.dados) : undefined,
		evento.acao === 'desativar_usuario' && dados.destinoNome
			? `carteira para ${dados.destinoNome}`
			: undefined,
		evento.cliente,
		evento.acao === 'editar_regras_operacionais' ? mudancaDasRegras(evento.dados) : undefined,
		dados.tipo && NOME_DO_DOCUMENTO[dados.tipo] ? NOME_DO_DOCUMENTO[dados.tipo].toLowerCase() : undefined,
		texto(dados.motivo),
		texto(dados.de) && texto(dados.para)
			? `${legivel(dados.de as string)} → ${legivel(dados.para as string)}`
			: texto(dados.para)
				? `para ${legivel(dados.para as string)}`
				: undefined,
		texto(dados.estado) ? legivel(dados.estado as string) : undefined,
		texto(dados.etapa) ? legivel(dados.etapa as string) : undefined,
		dados.finalidade ? `finalidade: ${legivel(dados.finalidade)}` : undefined,
	].filter(Boolean)
	return partes.length ? partes.join(' · ') : evento.entidade
}

/** Quem agiu: a pessoa, com o papel legível; sem pessoa, o cliente pelo app ou o sistema. */
export function autorDoEvento(evento: {
	autor: string | null
	papel: string | null
	autorTipo?: 'USUARIO' | 'CLIENTE' | 'SISTEMA'
}): { nome: string; perfil: string | null } {
	if (evento.autor) return { nome: evento.autor, perfil: evento.papel ? papelLegivel(evento.papel) : null }
	if (evento.autorTipo === 'CLIENTE') return { nome: 'Cliente', perfil: 'pelo app' }
	return { nome: 'Sistema', perfil: null }
}
