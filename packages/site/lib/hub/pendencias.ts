/**
 * O que o Hub promete e ainda não faz (spec 2026-09-25-hub-ainda-nao-implementado-design.md).
 * Cada controle sem destino leva à G06 por `pendente(id)`, e a página `/dwhub/em-construcao`
 * lista tudo, as sem task primeiro. Resolveu uma? O botão ganha ação e o item sai daqui (o
 * teste de uso reclama se sobrar).
 */
export interface Pendencia {
	titulo: string
	/** Códigos das telas de onde se chega aqui (pen). */
	telas: readonly string[]
	/** O que falta construir para o controle funcionar. */
	falta: string
	/** Id da task no ClickUp, ou `null` enquanto ninguém criou. */
	task: string | null
	/** Botão redundante: remover é decisão de desenho (Gabriel, no pen). */
	talvezRemover?: true
}

export const PENDENCIAS = {
	'nova-simulacao-pela-lista': {
		titulo: 'Nova simulação a partir da lista',
		telas: ['A03', 'A07', 'C01'],
		falta: 'Escolher o processo antes de abrir a C04: a simulação é sempre de um processo.',
		task: null,
	},
	'detalhe-do-evento-de-auditoria': {
		titulo: 'Detalhe de um evento da auditoria',
		telas: ['A12'],
		falta: 'A tela de detalhe do evento (tela 70 do mapa).',
		task: null,
	},
	'convidar-usuario': {
		titulo: 'Convidar usuário',
		telas: ['D03'],
		falta:
			'A tela de convite (62 do mapa) e o reenvio. A API já tem ConvidarUsuario; o front só tem o aceite.',
		task: null,
	},
	'cadastrar-empreendimento': {
		titulo: 'Cadastrar empreendimento',
		telas: ['A09'],
		falta: 'A tela de cadastro de empreendimento (53 do mapa).',
		task: '86e3dbq47',
	},
	'cadastrar-unidade': {
		titulo: 'Cadastrar unidade',
		telas: ['A10'],
		falta: 'A tela de cadastro de unidade (59 do mapa).',
		task: '86e3dbq47',
	},
	'editar-empreendimento': {
		titulo: 'Editar empreendimento',
		telas: ['A10'],
		falta: 'A edição do empreendimento (57 do mapa).',
		task: '86e3dbq47',
	},
	'publicar-empreendimento-no-app': {
		titulo: 'Ocultar ou publicar no app',
		telas: ['A10'],
		falta: 'Ligar a publicação do empreendimento no app do cliente.',
		task: '86e3dbq47',
	},
	'nova-acao-sem-definicao': {
		titulo: 'Nova ação',
		telas: ['G04', 'G05', 'B16', 'A03'],
		falta: 'O pen desenhou o botão e ninguém definiu o que ele faz.',
		task: null,
		talvezRemover: true,
	},
	'cadastrar-lead': {
		titulo: 'Cadastrar lead',
		telas: ['B01'],
		falta: 'Criar lead pelo Hub; hoje ele só nasce na B14 ("Abrir um lead").',
		task: null,
	},
	'registrar-contato-pela-navbar': {
		titulo: 'Registrar contato pela barra',
		telas: ['B02'],
		falta: 'Escolher o lead antes; a ação já existe na linha de cada lead.',
		task: null,
		talvezRemover: true,
	},
	'agendar-visita-pela-navbar': {
		titulo: 'Agendar visita pela barra',
		telas: ['B05'],
		falta: 'Escolher o interesse antes; o agendamento já existe na linha de cada interesse.',
		task: null,
		talvezRemover: true,
	},
	'iniciar-negociacao-pelo-estoque': {
		titulo: 'Iniciar negociação a partir do estoque',
		telas: ['B10'],
		falta: 'Escolher o cliente antes: a B07 exige ?cliente=.',
		task: null,
	},
	'registrar-entrega-do-imovel': {
		titulo: 'Registrar a entrega do imóvel',
		telas: ['B08'],
		falta: 'A confirmação da entrega (desenho e diálogo). A API está pronta: PATCH /negociacoes/:id/etapa.',
		task: null,
	},
	'historico-de-documentos': {
		titulo: 'Histórico de documentos',
		telas: ['B09'],
		falta: 'O histórico de envios e revisões dos documentos do cliente.',
		task: null,
	},
	'ver-documento-pelo-corretor': {
		titulo: 'Ver documento (corretor)',
		telas: ['B09'],
		falta: 'Um visualizador de documento para o corretor; a C03 é só do correspondente.',
		task: null,
	},
	'central-de-notificacoes': {
		titulo: 'Central de notificações',
		telas: ['todas'],
		falta: 'A tela G02, que o sino abre.',
		task: '86e3dbq6d',
	},
	'busca-global': {
		titulo: 'Busca global',
		telas: ['todas'],
		falta: 'A tela G01: resultados agrupados por cliente, CPF e unidade.',
		task: null,
	},
	'busca-nas-listas': {
		titulo: 'Busca nas listas',
		telas: ['D04', 'A03', 'D03', 'A07', 'A10'],
		falta: 'Filtrar a lista pelo texto digitado.',
		task: '86e3dbq8w',
	},
	'filtros-das-listas': {
		titulo: 'Filtros das listas',
		telas: ['D04', 'A03', 'A12', 'D03', 'A07', 'A09', 'C01', 'B01', 'B04', 'B02', 'B05'],
		falta: 'O menu de opções do filtro e o recorte na API.',
		task: '86e3dbq8w',
	},
	'visualizador-de-documento': {
		titulo: 'Visualizador de documento',
		telas: ['C03'],
		falta: 'Mostrar o arquivo de verdade (zoom e girar); hoje é o desenho de exemplo do pen.',
		task: null,
	},
	'historico-do-processo': {
		titulo: 'Histórico do processo',
		telas: ['C02'],
		falta: 'A aba "Histórico" do processo na Caixa.',
		task: null,
	},
	'redistribuir-carteira-pela-linha': {
		titulo: 'Redistribuir carteira',
		telas: ['D03'],
		falta: 'A redistribuição avulsa pela linha da equipe; hoje ela só acontece ao desativar.',
		task: null,
	},
	'permissoes-do-usuario': {
		titulo: 'Permissões do usuário',
		telas: ['D03'],
		falta: 'A tela de perfil e permissões do usuário (63 do mapa).',
		task: null,
	},
	'historico-da-unidade': {
		titulo: 'Histórico da unidade',
		telas: ['A10'],
		falta: 'O detalhe e o histórico da unidade (58 do mapa).',
		task: null,
	},
	'abas-do-cliente': {
		titulo: 'Abas do cliente',
		telas: ['D05', 'B16'],
		falta: 'O conteúdo das abas Interesses, Documentos, Negociação, Financiamento, Visitas e Histórico.',
		task: '86e3dbq00',
	},
	'abas-da-negociacao': {
		titulo: 'Abas da negociação',
		telas: ['B08'],
		falta: 'O conteúdo das abas Documentos, Financiamento, Visitas e Histórico, e as contagens.',
		task: null,
	},
	'registrar-interesse-pelo-hub': {
		titulo: 'Registrar interesse pelo Hub',
		telas: ['B14'],
		falta: 'Registrar o interesse do cliente numa unidade pelo Hub; hoje só pelo app.',
		task: null,
	},
} as const satisfies Record<string, Pendencia>

export type IdDaPendencia = keyof typeof PENDENCIAS

export function rotaDaPendencia(id: IdDaPendencia): string {
	return `/dwhub/em-construcao/${id}`
}

/** A ação de clique de um controle sem destino: vai para a G06 daquela pendência. */
export function pendente(id: IdDaPendencia): () => void {
	return () => {
		window.location.assign(rotaDaPendencia(id))
	}
}

export function pendenciaPorId(id: string): (Pendencia & { id: IdDaPendencia }) | null {
	if (!Object.prototype.hasOwnProperty.call(PENDENCIAS, id)) return null
	const chave = id as IdDaPendencia
	return { id: chave, ...PENDENCIAS[chave] }
}

/** A lista da página: primeiro o que não tem task, que é o que falta criar no backlog. */
export function pendenciasEmOrdem(): (Pendencia & { id: IdDaPendencia })[] {
	return (Object.keys(PENDENCIAS) as IdDaPendencia[])
		.map(id => ({ id, ...PENDENCIAS[id] }) as Pendencia & { id: IdDaPendencia })
		.sort(
			(a, b) =>
				Number(a.task !== null) - Number(b.task !== null) || a.titulo.localeCompare(b.titulo, 'pt-BR'),
		)
}

export function urlDaTask(task: string): string {
	return `https://app.clickup.com/t/${task}`
}
