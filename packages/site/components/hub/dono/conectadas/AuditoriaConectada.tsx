'use client'

import { ScanSearch } from 'lucide-react'
import { useLeitura } from '@/lib/hub/api'
import { pendente } from '@/lib/hub/pendencias'
import { EstadoDaTela } from '../../EstadoDaTela'
import { Auditoria, type TipoEventoAuditoria } from '../Auditoria'
import { NOME_DO_DOCUMENTO } from './documentos'

/** O que `GET /hub/admin/auditoria` devolve (TrilhaDeAuditoriaOutputSchema, na API). */
interface TrilhaLida {
	total: number
	eventos: {
		id: string
		em: Date
		acao: string
		entidade: string
		entidadeId: string
		autor: string | null
		papel: string | null
		cliente: string | null
		dados: Record<string, unknown>
	}[]
}

/**
 * Como cada ação auditada se lê na tela. A API manda a ação e os dados crus; o título e o tipo
 * (que decide ícone e tom) são apresentação. Ação fora desta tabela ainda aparece — com o nome
 * da ação e o desenho neutro —, porque a trilha não pode esconder evento.
 */
const LEITURA_DA_ACAO: Record<string, { titulo: string; tipo: TipoEventoAuditoria }> = {
	baixar_documento: { titulo: 'Documento baixado', tipo: 'DOCUMENTO_BAIXADO' },
	obter_documento: { titulo: 'Documento aberto', tipo: 'DOCUMENTO_BAIXADO' },
	abrir_arquivo_do_documento: { titulo: 'Documento aberto', tipo: 'DOCUMENTO_BAIXADO' },
	confirmar_anexo: { titulo: 'Documento anexado', tipo: 'DOCUMENTO_ANEXADO' },
	enviar_documento_do_onboarding: { titulo: 'Documento enviado pelo cliente', tipo: 'DOCUMENTO_ANEXADO' },
	aprovar_documento: { titulo: 'Documento aprovado', tipo: 'DOCUMENTO_ANEXADO' },
	devolver_documento: { titulo: 'Documento devolvido', tipo: 'ACESSO_NEGADO' },
	registrar_retorno: { titulo: 'Conformidade registrada', tipo: 'RETORNO_CAIXA' },
	registrar_envio_a_caixa: { titulo: 'Documentação enviada ao banco', tipo: 'RETORNO_CAIXA' },
	avancar_etapa_bancaria: { titulo: 'Etapa do financiamento avançada', tipo: 'RETORNO_CAIXA' },
	registrar_simulacao: { titulo: 'Simulação cadastrada', tipo: 'RETORNO_CAIXA' },
	aprovar_solicitacao: { titulo: 'Solicitação aprovada', tipo: 'TROCA_APROVADA' },
	recusar_solicitacao: { titulo: 'Solicitação recusada', tipo: 'ACESSO_NEGADO' },
	abrir_solicitacao: { titulo: 'Solicitação aberta', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	liberar_continuacao: { titulo: 'Lead liberado manualmente', tipo: 'LEAD_LIBERADO' },
	iniciar_negociacao: { titulo: 'Negociação iniciada', tipo: 'NEGOCIACAO_INICIADA' },
	avancar_etapa: { titulo: 'Etapa da negociação avançada', tipo: 'NEGOCIACAO_INICIADA' },
	trocar_unidade: { titulo: 'Unidade trocada pelo corretor', tipo: 'TROCA_APROVADA' },
	cancelar_negociacao: { titulo: 'Negociação cancelada', tipo: 'ACESSO_NEGADO' },
	avisar_desistencia: { titulo: 'Aviso de desistência ao Dono', tipo: 'ACESSO_NEGADO' },
	sinalizar_documentacao_anexada: {
		titulo: 'Documentação anexada pelo corretor',
		tipo: 'CORRESPONDENTE_ATRIBUIDO',
	},
	redistribuir_processos: { titulo: 'Processos redistribuídos', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	transferir_carteira: { titulo: 'Carteira transferida', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	convidar_usuario: { titulo: 'Usuário convidado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	reenviar_convite: { titulo: 'Convite reenviado', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	desativar_usuario: { titulo: 'Acesso desativado', tipo: 'ACESSO_NEGADO' },
	bloquear_unidade: { titulo: 'Unidade bloqueada', tipo: 'ACESSO_NEGADO' },
	liberar_unidade: { titulo: 'Unidade desbloqueada', tipo: 'TROCA_APROVADA' },
	agendar_visita: { titulo: 'Visita agendada', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
	editar_regras_operacionais: { titulo: 'Regras operacionais alteradas', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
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

/** O complemento da linha: sobre quem e sobre o quê o evento foi. */
/** "Ana → Bruno · 12 clientes": a carteira que mudou de mãos (fase 2B), sem outra leitura. */
function carteiraMovida(dados: Record<string, unknown>): string | undefined {
	if (typeof dados.origemNome !== 'string' || typeof dados.destinoNome !== 'string') return undefined
	const clientes = typeof dados.clientes === 'number' ? dados.clientes : 0
	return `${dados.origemNome} → ${dados.destinoNome} · ${clientes} ${clientes === 1 ? 'cliente' : 'clientes'}`
}

function alvo(evento: TrilhaLida['eventos'][number]): string {
	const dados = evento.dados as Record<string, string | undefined>
	const partes = [
		evento.acao === 'transferir_carteira' ? carteiraMovida(evento.dados) : undefined,
		evento.acao === 'desativar_usuario' && dados.destinoNome
			? `carteira para ${dados.destinoNome}`
			: undefined,
		evento.cliente,
		evento.acao === 'editar_regras_operacionais' ? mudancaDasRegras(evento.dados) : undefined,
		dados.tipo && NOME_DO_DOCUMENTO[dados.tipo] ? NOME_DO_DOCUMENTO[dados.tipo].toLowerCase() : undefined,
		dados.motivo,
		dados.de && dados.para ? `${dados.de} → ${dados.para}` : dados.para ? `para ${dados.para}` : undefined,
		dados.etapa,
		dados.finalidade ? `finalidade: ${dados.finalidade.toLowerCase().replace(/_/g, ' ')}` : undefined,
	].filter(Boolean)
	return partes.length ? partes.join(' · ') : evento.entidade
}

/** A12 ligada à API. Os filtros do pen ainda não têm estado: a leitura abre na última semana. */
export function AuditoriaConectada({ iniciais }: { iniciais: string }) {
	const leitura = useLeitura<TrilhaLida>('/hub/admin/auditoria')
	const navbar = { ativa: undefined, iniciais, acao: { rotulo: 'Ver detalhe', icone: ScanSearch } }
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { total, eventos } = leitura.dados
	return (
		<Auditoria
			iniciais={iniciais}
			periodo="Últimos 7 dias"
			contagem={`${total} ${total === 1 ? 'evento' : 'eventos'} no período`}
			aoVerDetalhe={pendente('detalhe-do-evento-de-auditoria')}
			eventos={eventos.map(e => {
				const leituraDaAcao = LEITURA_DA_ACAO[e.acao]
				return {
					id: e.id,
					hora: new Intl.DateTimeFormat('pt-BR', {
						hour: '2-digit',
						minute: '2-digit',
						timeZone: 'America/Fortaleza',
					}).format(e.em),
					tipo: leituraDaAcao?.tipo ?? 'CORRESPONDENTE_ATRIBUIDO',
					titulo: leituraDaAcao?.titulo ?? e.acao.replace(/_/g, ' '),
					alvo: alvo(e),
					autor: { nome: e.autor ?? 'Sistema', perfil: e.papel ?? null },
				}
			})}
		/>
	)
}
