import { z } from 'zod'

/**
 * O formato de `dados` de cada ação auditada, pelo `name` do usecase.
 *
 * É a fonte do catálogo da spec `2026-09-18-auditoria-design.md`: o `Handler.auditar` só
 * aceita, em tipo, o formato da ação do próprio usecase, e a gravação confere de novo em
 * runtime — dado de auditoria não depende de o tipo ter sido respeitado.
 *
 * `dados` guarda o que a ação decide e a linha da entidade não conta sozinha. **Nada
 * sensível**: nem senha, nem token, nem CPF — o cliente já está em `cliente_id`. Um teste
 * percorre este mapa e falha se aparecer campo com esses nomes.
 */
/**
 * Para onde o interesse, a negociação e a visita apontam (task 93): o empreendimento e a preferência de
 * andar. A unidade só existe no que veio de antes; os eventos de antes guardam só ela.
 */
const ALVO = {
	empreendimentoId: z.string().nullable(),
	preferenciaAndar: z.string().nullable(),
	unidadeId: z.string().nullable(),
}

/**
 * Quem tinha e quem ficou com o acesso da pré-análise do cliente nesta ação (task 106.5, E-12, LGPD): o que
 * `reavaliarPreAnalise` devolve, pelo `trocaNaTrilha`. Obrigatória onde a ação sempre reavalia; `.optional()` onde um
 * caminho dela não reavalia (a repetição do envio, a decisão da identidade que não anda).
 *
 * `ficouOrfa` só aparece quando esta ação deixou a pré-análise aberta sem correspondente: é o sinal do aviso aos
 * Gerentes (E-3b). `literal(true)`, e não `boolean`: o objeto interno não é `strict`, e um `false` gravado por engano
 * falha aqui em vez de sumir.
 */
const TROCA_DA_PRE_ANALISE = z.object({
	correspondenteAntes: z.string().nullable(),
	correspondenteDepois: z.string().nullable(),
	ficouOrfa: z.literal(true).optional(),
})

export const DADOS_POR_ACAO = {
	// cliente e jornada
	/**
	 * Desde a task 29 a identificação só abre um desafio e nunca cria cliente nem emite token. `situacao` diz o
	 * caminho; `desafioId` e `canal` só existem quando um desafio foi aberto. Os eventos de antes (`novo`,
	 * `corretorId`, `leadId`) ficam gravados como estão e não são relidos por este formato.
	 */
	identificar_cliente: z.object({
		situacao: z.enum(['CODIGO_ENVIADO', 'INFORME_CONTATO', 'FALE_COM_A_DW']),
		desafioId: z.string().optional(),
		canal: z.string().optional(),
		/** A versão dos termos aceita (task 29, frente 3). Opcional: os eventos de antes não têm. */
		termosVersao: z.string().optional(),
	}),
	/** Envio do código ao e-mail informado (CPF desconhecido) ou reenvio (task 29). Nunca o e-mail, o código ou o CPF. */
	informar_contato: z.object({ desafioId: z.string(), canal: z.string() }),
	reenviar_codigo: z.object({ desafioId: z.string(), canal: z.string() }),
	/**
	 * Renovação do token do app (task 29): `sessaoId` é a sessão nova; `revogadas` é quantas caíram quando um refresh
	 * já substituído voltou (reuso). Nunca o refresh nem o hash.
	 */
	renovar_sessao: z
		.object({
			sessaoId: z.string().optional(),
			revogadas: z.number().optional(),
			/** A repetição tolerada de 10 min: renovou de novo com o mesmo refresh, sem alarme. */
			repetida: z.literal(true).optional(),
		})
		.refine(d => (d.sessaoId === undefined) !== (d.revogadas === undefined), {
			message: 'renovar_sessao leva exatamente um de sessaoId (renovou) ou revogadas (reuso)',
		})
		.refine(d => d.repetida === undefined || d.sessaoId !== undefined, {
			message: 'repetida só acompanha sessaoId',
		}),
	/** O "Sair" do app (task 31): a sessão daquele refresh foi revogada. Nunca o refresh nem o hash. */
	encerrar_sessao: z.object({ sessaoId: z.string() }),
	/**
	 * O código certo (task 29): `novo` é o cliente que nasceu agora; `corretorId` é o do link, só quando nasceu com um.
	 * `jornadaIniciada` (frente 3): se a jornada nasceu nesta verificação; os eventos de antes não têm. Nunca o
	 * código, o CPF ou o token.
	 */
	verificar_codigo: z.object({
		desafioId: z.string(),
		novo: z.boolean(),
		corretorId: z.string().optional(),
		jornadaIniciada: z.boolean().optional(),
	}),
	/**
	 * `consentimento` só nos eventos de antes da task 58: era a autorização da consulta de crédito,
	 * que o cadastro não faz mais (o Serasa saiu do fluxo).
	 */
	/**
	 * `corretorId` nulo quando o Gerente cadastra (task 60: o cliente espera a atribuição); `leadId` desde
	 * a task 60, que abre o lead no cadastro.
	 */
	cadastrar_cliente: z.object({
		corretorId: z.string().nullable(),
		leadId: z.string().optional(),
		consentimento: z.boolean().optional(),
	}),
	/** A renda declarada antes e depois; `de` nulo é a primeira declaração. */
	declarar_renda: z.object({
		de: z.object({ tipo: z.string(), valorMensalCentavos: z.number().nullable() }).nullable(),
		para: z.object({ tipo: z.string(), valorMensalCentavos: z.number().nullable() }),
	}),
	/** O estado civil declarado antes e depois (task 105); `de` nulo é a primeira declaração. */
	declarar_estado_civil: z.object({ de: z.string().nullable(), para: z.string() }),
	/** A renda que o próprio cliente declarou no app (task 29, frente 4), no formato do `declarar_renda`. */
	/** A conta sem senha do app (task 29, frente 4); nunca o nome nem o telefone. `repetida` é o toque duplo. */
	criar_conta: z.object({ repetida: z.boolean() }),
	/**
	 * O nome e o WhatsApp que o app gravou (task 119, D-3); nunca nenhum dos dois. `repetida` é o contato que já estava
	 * completo: nada foi gravado, e o `Handler` que registra exige um evento por execução.
	 */
	contato_informado: z.object({ repetida: z.boolean() }),
	/** A recusa explícita da pré-aprovação e o motivo, que o detalhe mostra ao Gerente (task 29, frente 4). */
	/**
	 * A revisão do corretor na pré-aprovação do app (task 29, frente 4): conferir (não aprova, #297) e devolver, e o
	 * desfecho que ela deu, se deu.
	 */
	conferir_documento_da_pre_aprovacao: z.object({
		tipo: z.string(),
		situacao: z.string(),
		desfecho: z.string().nullable(),
		preAnalise: TROCA_DA_PRE_ANALISE,
	}),
	devolver_documento_da_pre_aprovacao: z.object({
		tipo: z.string(),
		situacao: z.string(),
		motivo: z.string(),
		desfecho: z.string().nullable(),
		preAnalise: TROCA_DA_PRE_ANALISE,
	}),
	recusar_pre_aprovacao: z.object({ motivo: z.string(), preAnalise: TROCA_DA_PRE_ANALISE }),
	/** O Gerente liberou a recusada depois da conversa (task 29, frente 4, R3). */
	liberar_pre_aprovacao_recusada: z.object({ motivo: z.string(), preAnalise: TROCA_DA_PRE_ANALISE }),
	/**
	 * O cliente mandou a primeira leva para a análise no app (task 29, frente 4); `repetida` é o toque duplo, que não
	 * reavalia a pré-análise e por isso não leva `preAnalise` (task 106.5).
	 */
	enviar_para_analise: z.object({ repetida: z.boolean(), preAnalise: TROCA_DA_PRE_ANALISE.optional() }),
	/**
	 * O Gerente atribuiu à mão a pré-análise órfã (task 106.5, E-3b): de ninguém ao correspondente escolhido. A entidade
	 * do evento é a `pre_analise`.
	 */
	atribuir_pre_analise: z.object({ preAnalise: TROCA_DA_PRE_ANALISE }),
	informar_renda: z.object({
		de: z.object({ tipo: z.string(), valorMensalCentavos: z.number().nullable() }).nullable(),
		para: z.object({ tipo: z.string(), valorMensalCentavos: z.number().nullable() }),
	}),
	/** Os campos de contato que mudaram (nunca os valores) e quantas sessões do app caíram com a troca do e-mail. */
	editar_contato_do_cliente: z.object({
		campos: z.array(z.enum(['email', 'telefone'])),
		sessoesRevogadas: z.number(),
	}),
	iniciar_jornada: z.object({}),
	/**
	 * O passo de crédito do app sem o bureau (task 58): a jornada saiu de `de` (`CPF_INFORMADO`) para
	 * `para`. Só a passagem grava; a chamada repetida do app, não (review da #177).
	 */
	liberar_jornada_sem_consulta: z.object({ de: z.string(), para: z.string() }),
	// lead
	abrir_lead: z.object({ estado: z.string() }),
	/**
	 * A página de captura (task 60): `novo` falso quando o WhatsApp já estava na fila sem cliente (o lead é
	 * o mesmo). A origem e o corretor de origem são os do lead gravado. Sem nome, telefone nem link.
	 */
	capturar_lead: z.object({
		novo: z.boolean(),
		origem: z.string().nullable(),
		corretorOrigemId: z.string().optional(),
	}),
	/** O "Novo lead" da B01: o cliente do Hub nasce junto, e o evento fica no `cliente_id` dele. */
	/**
	 * `corretorId`: quem recebeu o lead, o próprio corretor; quando o Gerente cadastra, o escolhido até a
	 * task 60 e nulo desde ela (o lead espera a atribuição).
	 * `consentimento` só nos eventos de antes da task 58: a autorização da consulta de crédito, que o
	 * "Novo lead" não pede mais.
	 */
	cadastrar_lead_pelo_hub: z.object({
		estado: z.string(),
		corretorId: z.string().nullable(),
		consentimento: z.boolean().optional(),
	}),
	// o envio da distribuição que o contato da gerente tirou (decisão de 22/12, review da #439)
	registrar_contato: z.object({
		estado: z.string(),
		retirado: z.object({ envioId: z.string(), corretorId: z.string() }).optional(),
	}),
	/** `semConsulta`: a jornada saiu de `CPF_INFORMADO` sem resposta do bureau (desde a task 58, sempre). */
	/** `jornadaJaLiberada`: o crédito foi aprovado antes, com o lead encerrado; só o lead mudou (#158). */
	liberar_continuacao: z.object({
		motivo: z.string(),
		semConsulta: z.boolean().optional(),
		jornadaJaLiberada: z.boolean().optional(),
	}),
	encerrar_sem_possibilidade: z.object({ estado: z.string() }),
	/**
	 * A rotina apagou o lead sem cliente sem contato desde `antesDe` (D-35): quantas conversas, envios e notificações saíram
	 * com ele, e quantos pedidos do titular ficaram sem titular. Sem nome nem telefone.
	 */
	apagar_lead_sem_contato: z.object({
		antesDe: z.string(),
		conversas: z.number(),
		envios: z.number(),
		notificacoes: z.number(),
		pedidos: z.number(),
	}),
	/**
	 * O envio do lead a um corretor, com aceite em 5 minutos (task 63). `corretorNome` é da equipe, para a
	 * A12 dizer para quem sem outra leitura; `expiraEm` em ISO.
	 */
	enviar_lead: z.object({
		envioId: z.string(),
		corretorId: z.string(),
		corretorNome: z.string(),
		expiraEm: z.string(),
		/** A gerente que envia o lead a si mesma: o lead é dela na hora, sem aceite (task 118). */
		aceitoNaHora: z.literal(true).optional(),
		/** Só com `aceitoNaHora`: o responsável de antes, nulo quando não havia. */
		deId: z.string().nullable().optional(),
		/**
		 * O envio da distribuição que esperava o aceite e que a gerente tirou ao mandar à mão (decisão de 22/12): de quem
		 * era, para a trilha dizer de quem o lead saiu.
		 */
		retirado: z.object({ envioId: z.string(), corretorId: z.string() }).optional(),
	}),
	/** `deId`: o responsável de antes, nulo quando não havia (o lead sem corretor). */
	aceitar_lead: z.object({ envioId: z.string(), deId: z.string().nullable() }),
	recusar_lead: z.object({ envioId: z.string() }),
	/**
	 * A triagem do lead (task 62): o resultado (`TriagemDoLead`) e se quem triou foi o correspondente a quem
	 * ela estava delegada. A descrição não entra: é texto livre sobre a pessoa, e fica só no lead.
	 */
	triar_lead: z.object({ triagem: z.string(), delegada: z.boolean() }),
	/**
	 * O vínculo do lead da captura ao cliente do CPF (task 75), pelo Gerente. O evento fica no lead que ficou
	 * (o da captura; na fusão, o do cliente) e no `cliente_id`. `leadDaCapturaId` é o lead da captura, que
	 * na fusão (`fundido`) deixa de existir: é por ele que a trilha de antes do vínculo se acha. `clienteNovo`:
	 * o CPF não tinha cliente, e o cliente nasceu aqui. `responsavelId`: o responsável da captura, que passou
	 * a ser o do cliente (nulo sem ele); `corretorDoClienteId`: o do cliente antes do vínculo. Sem CPF, nome
	 * nem telefone.
	 */
	vincular_lead: z.object({
		leadDaCapturaId: z.string(),
		clienteNovo: z.boolean(),
		fundido: z.boolean(),
		responsavelId: z.string().nullable(),
		corretorDoClienteId: z.string().nullable(),
		/** Os pedidos do titular do lead da captura, que passaram ao cliente. */
		pedidosDoTitular: z.number(),
		/** Os envios ao corretor do lead da captura que passaram ao lead do cliente, na fusão. */
		envios: z.number(),
		/**
		 * A fusão no meio da distribuição automática (review da #439): a passagem do lead da captura passou ao lead que
		 * ficou, e a distribuição segue com ele; a aceita leva a cobrança do primeiro contato (N5, revisão 2 da #439).
		 */
		distribuicao: z.literal(true).optional(),
		/**
		 * A passagem do lead da captura acabou na fusão: o lead que ficou já tinha a passagem aceita, que segue com a
		 * cobrança dela (N5, revisão 2 da #439).
		 */
		distribuicaoEncerrada: z.literal(true).optional(),
	}),
	/** A triagem passada a um correspondente (task 62); o nome, para a trilha ler sem outra consulta. */
	delegar_triagem: z.object({ correspondenteId: z.string(), correspondenteNome: z.string() }),
	/** O Gerente pegou a triagem de volta; `correspondenteId`, de quem ela saiu. */
	retomar_triagem: z.object({ correspondenteId: z.string() }),
	// crédito — nunca o CPF; a consulta é achada pela `entidade_id`
	consultar_credito: z.object({ resultado: z.string(), reusada: z.boolean(), tentativas: z.number() }),
	/** Sem chamador desde a task 58 (o Serasa saiu do fluxo): o usecase fica, desligado. */
	aplicar_resultado_de_credito: z.object({
		resultado: z.string(),
		reconsulta: z.boolean(),
		aplicado: z.boolean(),
		leadId: z.string().nullable(),
	}),
	// interesse — o alvo: o empreendimento e a preferência de andar (task 93); a unidade, só o de antes
	registrar_interesse: z.object({ ...ALVO, estado: z.string() }),
	/** `clienteAssumido`: o cliente não tinha corretor e a gerente o assumiu ao registrar (task 118). */
	registrar_interesse_do_corretor: z.object({
		...ALVO,
		estado: z.string(),
		clienteAssumido: z.literal(true).optional(),
	}),
	abrir_negociacao_direta: z.object({ ...ALVO, estado: z.string() }),
	avancar_interesse: z.object({ ...ALVO, estado: z.string() }),
	encerrar_interesse: z.object({ ...ALVO, estado: z.string() }),
	// negociação
	/** Desde a fase 1D a negociação nasce sem correspondente; eventos antigos guardam o `correspondenteId`. */
	/** `clienteAssumido`: o cliente não tinha corretor e a gerente o assumiu ao iniciar (task 118). */
	iniciar_negociacao: z.object({ ...ALVO, clienteAssumido: z.literal(true).optional() }),
	/**
	 * Na assinatura do contrato (task 70), a venda congelada: o VGV e a comissão, em texto decimal
	 * (nulos sem percentual na G05). Valor do imóvel, não dado pessoal.
	 */
	avancar_etapa: z.object({
		de: z.string(),
		para: z.string(),
		vgv: z.string().optional(),
		comissaoPercentual: z.string().nullable().optional(),
		comissao: z.string().nullable().optional(),
	}),
	/**
	 * A etapa personalizada da linha do tempo (task 67): o id da anotação e o tamanho do texto. O texto
	 * não entra — é livre e pode falar do cliente; fica só em `anotacao_da_negociacao`.
	 */
	anotar_etapa: z.object({ anotacaoId: z.string(), caracteres: z.number() }),
	// condução direta (fase 1A) — o motivo é obrigatório e só a auditoria o guarda
	trocar_unidade: z.object({ unidadeDe: z.string(), unidadePara: z.string(), motivo: z.string() }),
	/**
	 * O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12): a entidade, de onde para onde, a
	 * direção, as etapas do meio (puladas ao avançar, desfeitas ao voltar), o que deixou de valer (marcos, envio) e o
	 * motivo. No processo, `etapa` é a nova, para a trilha da C02; `semSegundaLeva` diz que o envio passou sem a segunda
	 * leva aprovada no Hub (documentos conferidos por fora); `pelaNegociacao`, que foi o forçar da negociação que o levou.
	 */
	forcar_etapa: z.object({
		entidade: z.enum(['lead', 'negociacao', 'processo_caixa']),
		de: z.string(),
		para: z.string(),
		direcao: z.enum(['AVANCAR', 'VOLTAR']),
		puladas: z.array(z.string()),
		desfeitos: z.array(z.string()),
		motivo: z.string(),
		etapa: z.string().optional(),
		semSegundaLeva: z.literal(true).optional(),
		/**
		 * O envio feito por fora que o avanço gravou (revisão da #441): a data é a do evento, e o protocolo, opcional, vai
		 * quando ela informou.
		 */
		envioPorFora: z.literal(true).optional(),
		protocolo: z.string().optional(),
		resultadoDoCredito: z.string().optional(),
		financeiroId: z.string().optional(),
		processoId: z.string().optional(),
		pelaNegociacao: z.literal(true).optional(),
		/**
		 * O lead movido pela gerente sai da distribuição automática (junção com a #439): o envio que esperava o aceite, que
		 * ela tirou do corretor.
		 */
		retirado: z.object({ envioId: z.string(), corretorId: z.string() }).optional(),
	}),
	cancelar_negociacao: z.object({
		de: z.string(),
		para: z.string(),
		motivo: z.string(),
		processoId: z.string().nullable(),
		/** A desistência pela parcela agendou o follow-up (task 71), ou apontou para o vivo (`followUpNovo`). */
		followUpId: z.string().optional(),
		followUpNovo: z.boolean().optional(),
	}),
	avisar_desistencia: z.object({ etapa: z.string(), motivo: z.string() }),
	/**
	 * Task 35: o Gerente manteve a venda depois do aviso; `motivo` é o que foi combinado, e `avisoId`, o aviso
	 * que ele tratou (review da #250: é por ele, e não pela hora, que o aviso sai da A01 e da A06).
	 */
	manter_venda: z.object({ etapa: z.string(), motivo: z.string(), avisoId: z.string() }),
	/**
	 * Documentação anexada (fase 1D) — `atribuido` é falso quando a negociação já tinha correspondente. `preAnalise`
	 * (task 106.5): o processo aberto encerra a pré-análise do cliente, e o acesso dela sai da trilha aqui (E-12).
	 */
	sinalizar_documentacao_anexada: z.object({
		processoId: z.string(),
		correspondenteId: z.string(),
		atribuido: z.boolean(),
		preAnalise: TROCA_DA_PRE_ANALISE,
	}),
	// solicitação
	abrir_solicitacao: z.object({ tipo: z.string(), estado: z.string() }),
	aprovar_solicitacao: z.object({ tipo: z.string(), estado: z.string() }),
	recusar_solicitacao: z.object({ tipo: z.string(), estado: z.string(), motivo: z.string() }),
	cancelar_solicitacao: z.object({ tipo: z.string(), estado: z.string() }),
	// equipe — nenhuma tem cliente
	convidar_usuario: z.object({ papel: z.string() }),
	reenviar_convite: z.object({ papel: z.string() }),
	aceitar_convite: z.object({ papel: z.string() }),
	/**
	 * `triagensDevolvidas`: os leads cuja triagem estava com o correspondente que mudou de papel (task 62).
	 * `preAnalisesOrfas`: os clientes cuja pré-análise aberta era dele e ficou sem correspondente (task 106.5, E-11).
	 */
	editar_permissoes: z.object({
		de: z.string(),
		para: z.string(),
		triagensDevolvidas: z.array(z.string()).optional(),
		preAnalisesOrfas: z.array(z.string()).optional(),
	}),
	/** `destinoId` quando a saída levou a carteira junto (fase 2B); o `transferir_carteira` não se repete. */
	/**
	 * `destinoId`/`destinoNome`: quem recebeu a carteira do corretor ou os processos do
	 * correspondente; `processoIds`, os processos que o correspondente passou adiante (item 43).
	 */
	desativar_usuario: z.object({
		ativo: z.boolean(),
		destinoId: z.string().optional(),
		destinoNome: z.string().optional(),
		processoIds: z.array(z.string()).optional(),
		/** Os leads cuja triagem estava delegada ao correspondente que saiu e voltou ao Gerente (task 62). */
		triagensDevolvidas: z.array(z.string()).optional(),
		/**
		 * Os clientes cuja pré-análise aberta era do correspondente que saiu e ficou sem correspondente (task 106.5,
		 * E-11, E-12): quem perdeu o acesso é a entidade do evento; quem fica com ele é o Gerente que atribuir.
		 */
		preAnalisesOrfas: z.array(z.string()).optional(),
	}),
	definir_disponibilidade: z.object({ disponivel: z.boolean() }),
	/** O número não entra (dado pessoal): o evento só diz que a pessoa trocou o próprio WhatsApp (task 92). */
	definir_meu_whatsapp: z.object({}),
	/** `origemId`: de quem saíram todos os processos, pela linha da equipe (task 26). */
	/** Os nomes (review da #256) faltam no evento de antes: a A12 os lê quando existem. */
	redistribuir_processos: z.object({
		processoIds: z.array(z.string()),
		origemId: z.string().optional(),
		origemNome: z.string().optional(),
		destinoNome: z.string().optional(),
	}),
	/** A origem é a `entidade_id`; as contagens dizem o que mudou de mãos (fase 2B). */
	transferir_carteira: z.object({
		destinoId: z.string(),
		/** Nomes da equipe, não do cliente: a trilha precisa dizer de quem e para quem sem outra leitura. */
		origemNome: z.string(),
		destinoNome: z.string(),
		clientes: z.number(),
		negociacoes: z.number(),
		interesses: z.number(),
		visitas: z.number(),
		/** O lead da captura de que a origem era responsável; desde a task 63, os eventos de antes não têm. */
		leads: z.number().optional(),
	}),
	// documento — `retomada` marca o pedido repetido que não mudou estado
	iniciar_anexo: z.object({ tipo: z.string(), situacao: z.string(), retomada: z.boolean() }),
	confirmar_anexo: z.object({ tipo: z.string(), situacao: z.string() }),
	/**
	 * Task 89: o documento personalizado. O nome e a descrição ficam na vaga (`documento_personalizado`),
	 * não aqui: texto livre pode trazer dado pessoal. `vagaNova` quando o anexo abriu a vaga junto.
	 */
	pedir_documento_personalizado: z.object({ negociacaoId: z.string() }),
	/** Task 97: o pedido sem arquivo cancelado por quem pediu (ou pelo Gerente). A vaga some; fica isto. */
	cancelar_pedido_de_documento: z.object({ negociacaoId: z.string() }),
	iniciar_anexo_personalizado: z.object({
		situacao: z.string(),
		retomada: z.boolean(),
		vagaNova: z.boolean(),
	}),
	enviar_documento_do_onboarding: z.object({ tipo: z.string(), situacao: z.string() }),
	/**
	 * `preAnalise` (task 106.5): só quando o cliente já tem pré-análise, que o confirmar reavalia; sem ela, a pré-análise
	 * não nasce aqui (nasce no envio para análise) e a chave fica de fora.
	 */
	confirmar_documento_do_onboarding: z.object({
		tipo: z.string(),
		situacao: z.string(),
		retomada: z.boolean(),
		preAnalise: TROCA_DA_PRE_ANALISE.optional(),
	}),
	/** O envio da segunda leva, ou do devolvido, pelo app (task 31). `retomada`: o mesmo arquivo pedido de novo. */
	iniciar_envio_da_leva: z.object({ tipo: z.string(), situacao: z.string(), retomada: z.boolean() }),
	/** A confirmação do envio do app (task 31). `retomada`: o app confirmou de novo o que já estava confirmado. */
	confirmar_documento_da_leva: z.object({ tipo: z.string(), situacao: z.string(), retomada: z.boolean() }),
	/**
	 * A decisão do correspondente (task 106.5, E-8, E-12). Em documento do onboarding grava o desfecho que ela deu na
	 * pré-aprovação (nulo se não decidiu) e a troca da pré-análise, como `conferir_`/`devolver_documento_da_pre_aprovacao`;
	 * em documento de negociação, que não passa por isso, os dois ficam de fora.
	 */
	aprovar_documento: z.object({
		tipo: z.string(),
		situacao: z.string(),
		desfecho: z.string().nullable().optional(),
		preAnalise: TROCA_DA_PRE_ANALISE.optional(),
	}),
	devolver_documento: z.object({
		tipo: z.string(),
		situacao: z.string(),
		motivo: z.string(),
		desfecho: z.string().nullable().optional(),
		preAnalise: TROCA_DA_PRE_ANALISE.optional(),
	}),
	obter_documento: z.object({ tipo: z.string() }),
	/** A folha do lead aberto (130.3): leitura de dado financeiro e da conversa, auditada como a abertura do documento. */
	ler_lead_aberto: z.object({ comConversa: z.boolean() }),
	abrir_arquivo_do_documento: z.object({ tipo: z.string() }),
	baixar_documento: z.object({ tipo: z.string(), finalidade: z.string(), descricao: z.string().nullable() }),
	// financiamento — o texto livre do retorno fica no próprio retorno, não aqui
	/**
	 * `preAnalise` (task 106.5, E-12): o processo aberto encerra a pré-análise do cliente, e quem perdeu o acesso fica
	 * na trilha, como na recusa. Opcional: os eventos de antes não a têm.
	 */
	// `peloForcar`: aberto pelo "Avançar para…" da negociação (21/12); o aviso da gerente sai do `forcar_etapa`
	abrir_processo_caixa: z.object({
		etapa: z.string(),
		preAnalise: TROCA_DA_PRE_ANALISE.optional(),
		peloForcar: z.literal(true).optional(),
	}),
	avancar_etapa_bancaria: z.object({ etapa: z.string() }),
	/** O banco entrou com a task 33; o evento de antes dela não tem o campo. */
	registrar_envio_a_caixa: z.object({
		etapa: z.string(),
		protocolo: z.string(),
		banco: z.string().optional(),
	}),
	/**
	 * O protocolo que completa o envio feito por fora pela gerente (revisão da #441). Sem `etapa`: não é chegada a uma
	 * etapa, e as contagens pela trilha a leriam como uma (segunda revisão da #441).
	 */
	registrar_protocolo_do_envio: z.object({ protocolo: z.string() }),
	/** `comPdf` fica gravado para a simulação sem PDF, se um dia o cadastro à mão voltar (spec, "Em aberto" 1). */
	registrar_simulacao: z.object({ etapa: z.string(), comPdf: z.boolean() }),
	/**
	 * A análise de crédito (task 65): a etapa a que o processo foi e o resultado. A condição do
	 * condicionado fica no processo, não aqui: texto livre pode falar do cliente.
	 */
	registrar_analise_de_credito: z.object({
		etapa: z.string(),
		resultado: z.string(),
		/**
		 * O follow-up mensal que o recusado e o condicionado agendam (task 71); `followUpNovo` falso quando
		 * o cliente já tinha um vivo, que continua.
		 */
		followUpId: z.string().optional(),
		followUpNovo: z.boolean().optional(),
		/**
		 * Se a análise levou descrição e print (task 96). O texto e o arquivo ficam no processo, não aqui.
		 * Ausentes nos eventos de antes da task.
		 */
		comDescricao: z.boolean().optional(),
		comPrint: z.boolean().optional(),
	}),
	/** O pedido da URL de envio do print da análise (task 96). Sem `etapa`: não é passo da trilha. */
	iniciar_print_da_analise: z.object({}),
	/** Evento do download do print da análise (task 96): sem finalidade e sem nada do arquivo. */
	baixar_print_da_analise: z.object({}),
	/** O pedido da URL de envio do PDF do simulador. Sem `etapa`: não é passo da trilha do processo. */
	iniciar_pdf_da_simulacao: z.object({}),
	/** Evento da `simulacao`: sem finalidade (não é o C07) e sem nada do arquivo. */
	baixar_pdf_da_simulacao: z.object({}),
	/** `financeiroId`: o financeiro que a conformidade abriu (task 68); só nela, e só se a negociação não tinha. */
	registrar_retorno: z.object({
		tipoRetorno: z.string(),
		abrePendencia: z.boolean(),
		etapa: z.string(),
		financeiroId: z.string().optional(),
	}),
	registrar_aceite_da_simulacao: z.object({ etapa: z.string() }),
	/**
	 * O "Refazer simulação" (task 87): o processo volta à simulação depois do aceite. O motivo é
	 * obrigatório e só a auditoria o guarda, como o da troca de unidade.
	 */
	refazer_simulacao: z.object({ etapa: z.string(), motivo: z.string() }),
	// A etapa de assinatura (task 03): os marcos 2 a 4. Nada do arquivo nem da renda vai para o evento.
	/** O pedido da URL de envio do formulário. Sem `etapa`: não é passo da trilha do processo. */
	iniciar_formulario: z.object({}),
	liberar_formulario: z.object({ etapa: z.string() }),
	/** Evento do download do formulário: sem finalidade e sem nada do arquivo (como o PDF da simulação). */
	baixar_formulario: z.object({}),
	registrar_entrevista_da_renda_informal: z.object({ etapa: z.string() }),
	/** `comArquivo`: o corretor subiu o PDF assinado (task 88); o correspondente registra sem arquivo. */
	registrar_assinado_recebido: z.object({ etapa: z.string(), comArquivo: z.boolean().optional() }),
	/** O pedido da URL de envio do PDF assinado pelo corretor (task 88). Sem `etapa`, como o do formulário. */
	iniciar_assinado: z.object({}),
	/** Evento do download do PDF assinado (task 88): sem finalidade e sem nada do arquivo. */
	baixar_assinado: z.object({}),
	resolver_pendencia: z.object({ retornoId: z.string(), etapa: z.string() }),
	registrar_contrato_assinado: z.object({ etapa: z.string() }),
	// financeiro (task 68) — o pós-conformidade; o número da nota fica só na tabela
	registrar_pagamento_da_prefeitura: z.object({ etapa: z.string() }),
	registrar_nota_emitida: z.object({ etapa: z.string(), valor: z.string() }),
	registrar_pagamento: z.object({ etapa: z.string(), valor: z.string(), forma: z.string() }),
	encerrar_financeiro: z.object({ etapa: z.string() }),
	// follow-up mensal (task 71) — o que o corretor registrou e o que ficou agendado; o aviso da rotina diz
	// a quem foi (`corretorId` nulo: aos Gerentes)
	avisar_follow_up_do_dia: z.object({
		proximoContatoEm: z.string(),
		motivo: z.string(),
		corretorId: z.string().nullable(),
		atrasado: z.boolean(),
	}),
	registrar_contato_do_follow_up: z.object({
		desfecho: z.string(),
		proximoContatoEm: z.string().nullable(),
		contatos: z.number(),
	}),
	// estoque — nenhuma tem cliente
	criar_empreendimento: z.object({ nome: z.string() }),
	editar_empreendimento: z.object({ nome: z.string() }),
	publicar_empreendimento: z.object({ publicado: z.boolean() }),
	ocultar_empreendimento: z.object({ publicado: z.boolean() }),
	criar_unidade: z.object({ empreendimentoId: z.string(), bloco: z.string(), numero: z.string() }),
	/**
	 * `estado` da unidade na edição e o antes/depois de cada campo que mudou (anexo B, item 41: o valor
	 * de uma unidade vendida mudava sem rastro). Opcionais só pelos eventos gravados antes de 29/09.
	 */
	editar_unidade: z.object({
		empreendimentoId: z.string(),
		bloco: z.string(),
		numero: z.string(),
		estado: z.string().optional(),
		alteracoes: z
			.record(
				z.string(),
				z.object({ de: z.union([z.string(), z.number()]), para: z.union([z.string(), z.number()]) }),
			)
			.optional(),
	}),
	bloquear_unidade: z.object({ de: z.string(), para: z.string(), motivo: z.string().nullable() }),
	liberar_unidade: z.object({ de: z.string(), para: z.string() }),
	// visita — datas em ISO; o histórico completo da remarcação fica em `visita_historico`
	agendar_visita: z.object({ interesseId: z.string(), ...ALVO, inicioEm: z.string() }),
	reagendar_visita: z.object({
		inicioAnterior: z.string(),
		inicioNovo: z.string(),
		motivo: z.string().nullable(),
	}),
	cancelar_visita: z.object({ estado: z.string(), motivo: z.string() }),
	registrar_desfecho_da_visita: z.object({ compareceu: z.boolean(), estado: z.string() }),
	// notificação — cada um mexe só na própria central; nenhuma tem cliente
	marcar_notificacao_como_lida: z.object({ retomada: z.boolean() }),
	// `tipos`: o "Marcar estas como lidas" da G02 com filtro (filtros de 20/10); o usecase já valida o enum
	marcar_todas_como_lidas: z.object({ quantidade: z.number(), tipos: z.array(z.string()).min(1).optional() }),
	// rotinas — autor SISTEMA; `desde` é o último movimento, em ISO, e é a chave de "um aviso por parada"
	sinalizar_processo_parado: z.object({ desde: z.string(), dias: z.number() }),
	sinalizar_cliente_sem_contato: z.object({ desde: z.string(), dias: z.number() }),
	/** A varredura recolheu um upload que o navegador nunca confirmou; `horas` é a espera. */
	recolher_anexo_abandonado: z.object({ enviadoEm: z.string(), horas: z.number() }),
	// identidade (task 29, frente 4) — nunca o CPF, a imagem do documento nem a selfie
	/**
	 * A identidade conferida no celular (spec de 17/11): o resultado, as notas da Human (é por elas que os limiares se
	 * ajustam), a versão do consentimento do rosto e o `RG_CPF` criado.
	 */
	registrar_identidade: z.object({
		resultado: z.string(),
		scores: z.object({ similaridade: z.number(), antispoof: z.number(), liveness: z.number() }),
		consentimentoVersao: z.string(),
		documentoId: z.string().nullable(),
		/** Só quando o RG novo reavaliou a pré-análise que o cliente já tinha (task 106.5, o R4). */
		preAnalise: TROCA_DA_PRE_ANALISE.optional(),
	}),
	// atendimento (Duda): nem texto, nem IGSID, nem anúncio; a entidade é a `conversa`
	/** Mensagem do Direct que o webhook recebeu. `nova` falso: a Meta reentregou, ou era o eco do próprio bot. */
	receber_mensagem: z.object({
		autor: z.string(),
		nova: z.boolean(),
		estado: z.string(),
	}),
	/** Mensagem de uma pessoa no chat do site ou do app. Nem o texto, nem a sessão. */
	conversar_no_chat: z.object({ canal: z.string(), estado: z.string() }),
	/**
	 * Uma rodada da Duda. `resultado`: `resposta`, `texto_fixo` (a IA falhou ou o teto de 40 respostas em 24 h, no
	 * `motivo`), `desistiu` (a equipe entrou ou a pessoa escreveu de novo enquanto a IA pensava), `eco_corrigido` (a
	 * conversa tinha ido para a equipe por um eco do próprio bot, e voltou) ou `nada`. `ferramentas`:
	 * as que deram certo, na ordem.
	 * Gravado antes de enviar: a entrega de cada parte está no `id_externo` da mensagem. `passagem`: a rodada passou a
	 * conversa para a equipe (a hora e o motivo, sem dado pessoal); é dela que o e-mail ao Gabriel é reenviado ao subir.
	 */
	responder: z.object({
		resultado: z.string(),
		ferramentas: z.array(z.string()),
		estado: z.string(),
		partes: z.number(),
		motivo: z.string().optional(),
		passagem: z.object({ desde: z.string(), motivo: z.string() }).optional(),
	}),
	/**
	 * A rotina apagou as mensagens que passaram da guarda de 12 meses (D-9): quantas, e de antes de quando. `conversaApagada`:
	 * era a última, e a conversa inteira saiu junto (D-32).
	 */
	apagar_mensagens_antigas: z.object({
		apagadas: z.number(),
		antesDe: z.string(),
		conversaApagada: z.literal(true).optional(),
	}),
	/**
	 * A Duda entregou o lead da conversa (entrega 5). `novo` falso: o WhatsApp já estava na fila, e o lead é o mesmo.
	 * `voltouAFila`: era um lead `SEM_POSSIBILIDADE`, que voltou como `NOVO` (D-29). `passagem`: nasceu quando a conversa
	 * passou para a equipe, com nome e WhatsApp anotados (D-28).
	 */
	entregar_lead: z.object({
		novo: z.boolean(),
		voltouAFila: z.literal(true).optional(),
		passagem: z.literal(true).optional(),
		/** Só no chat: o WhatsApp já tinha lead, e a conversa não se ligou a ele. */
		jaExistia: z.literal(true).optional(),
	}),
	/**
	 * Tentativa de resposta do bot pela Send API, em `partes` mensagens de até 1000 bytes. O evento é gravado antes de
	 * enviar; a entrega de cada parte está no `id_externo` da mensagem. `ecoCorrigido`: como no `responder`.
	 */
	enviar_mensagem: z.object({ partes: z.number(), ecoCorrigido: z.literal(true).optional() }),
	/** A gerente ligou ou desligou a Duda no Direct (task 130.5). */
	mudar_chave_da_duda: z.object({ ligada: z.boolean() }),
	/** O "Já resolvi" da lista de espera. `resolvido` falso: a conversa já tinha saído dela. */
	resolver_chamado_da_duda: z.object({ resolvido: z.boolean() }),
	// dispositivo — o cliente é o autor, e o token nunca entra no dado auditado
	registrar_dispositivo: z.object({
		plataforma: z.string(),
		reaproveitado: z.boolean(),
		podados: z.number(),
	}),
	remover_dispositivo: z.object({ plataforma: z.string() }),
	// o aparelho de quem usa o Hub: o autor é o próprio usuário, e o token também fica de fora
	registrar_dispositivo_da_equipe: z.object({
		plataforma: z.string(),
		reaproveitado: z.boolean(),
		podados: z.number(),
	}),
	remover_dispositivo_da_equipe: z.object({ plataforma: z.string() }),
	/**
	 * Um aviso de visita processado: quantos aparelhos tinha, quantos aceitaram a mensagem e o que
	 * houve com o e-mail de quem não recebeu push (task 30). Os eventos de antes da 30 não têm `email`.
	 */
	enviar_lembrete_de_visita: z.object({
		tipo: z.string(),
		aparelhos: z.number(),
		entregues: z.number(),
		atrasado: z.boolean(),
		email: z.string().optional(),
	}),
	editar_preferencias_de_notificacao: z.object({
		tiposSemEmail: z.array(z.string()),
		frequencia: z.string(),
	}),
	// regras operacionais (G05) — só os valores que mudaram, antes e depois. Prazos e limite são
	// números; o percentual da comissão (task 70) é texto decimal, nulo quando não definido.
	/**
	 * A meta de vendas do corretor no mês (task 73), com o antes e o depois; nulo é sem meta. A
	 * entidade do evento é o corretor (`usuario`).
	 */
	definir_meta: z.object({
		corretorId: z.string(),
		mes: z.string(),
		de: z.number().nullable(),
		para: z.number().nullable(),
	}),
	editar_regras_operacionais: z.object({
		antes: z.record(z.string(), z.union([z.number(), z.string(), z.null()])),
		depois: z.record(z.string(), z.union([z.number(), z.string(), z.null()])),
	}),
	// pedidos do titular (LGPD) — nenhum texto: descrição, comentário e resposta vivem no histórico
	// do pedido, e o complemento da recusa também
	/** `leadId`: o titular é o lead da página de captura, sem cliente (task 75); o evento fica sem `cliente_id`. */
	registrar_pedido_titular: z.object({ tipo: z.string(), canal: z.string(), leadId: z.string().optional() }),
	/** O próprio titular, no app: o cliente vem do token e nenhum texto entra. */
	pedir_eliminacao_da_conta: z.object({ tipo: z.string(), canal: z.string() }),
	/** A equipe torna o pedido do app em pedido do titular: o mesmo formato, sem texto. */
	acolher_pedido_do_app: z.object({ tipo: z.string(), canal: z.string() }),
	confirmar_identidade_do_titular: z.object({ meio: z.string() }),
	iniciar_analise_do_pedido: z.object({}),
	pausar_pedido_titular: z.object({}),
	retomar_pedido_titular: z.object({}),
	comentar_pedido_titular: z.object({}),
	/**
	 * Os nomes dos campos, nunca os valores. `avisados`: os ids que a regra avisa (`AVISO_LGPD`).
	 * `noCadastro` (review da #194): só quando a correção também trocou a cópia do contato deixada na captura
	 * (no lead do cliente vinculado) — os campos que mudaram no cadastro, que são os do aviso.
	 */
	corrigir_dados_do_titular: z.object({
		campos: z.array(z.string()),
		avisados: z.array(z.string()),
		noCadastro: z.array(z.string()).optional(),
	}),
	/**
	 * `conversasApagadas`: só na eliminação, as conversas do Instagram que saíram do banco junto com a resposta. `leadApagado`: a
	 * eliminação de um lead sem cliente o apagou na mesma transação (D-35, item 7).
	 */
	responder_pedido_titular: z.object({
		tipo: z.string(),
		email: z.string(),
		conversasApagadas: z.number().optional(),
		leadApagado: z.literal(true).optional(),
		/** Com `leadApagado`: quantas outras eliminações abertas do lead foram respondidas junto (P1 da #421). */
		respondidosJunto: z.number().optional(),
		/** Respondida junto com esta eliminação, do mesmo lead (D-35, P1 da #421). */
		junto: z.string().optional(),
	}),
	// distribuição automática dos leads (08/12/2026, refeita em 21/12) — a pausa é do próprio corretor e da gerente; o
	// resto é a rotina (autor SISTEMA)
	/** Uma por corretor; `pausadaAte` nulo é a volta; `pausadaPor`, quem tinha pausado, quando estava pausado. */
	definir_pausa_na_distribuicao: z.object({
		opcao: z.enum(['UMA_HORA', 'ATE_AMANHA', 'VOLTAR']),
		pausadaAte: z.string().nullable(),
		estavaPausada: z.boolean(),
		pausadaPor: z.string().nullable().optional(),
	}),
	/** `perdidos`: os envios seguidos sem resposta; `pausadaAte`, a próxima abertura. */
	pausar_por_falta_de_resposta: z.object({ perdidos: z.number(), pausadaAte: z.string() }),
	/** `tentativa` começa em 1; `doLink`, o corretor do link recebeu primeiro; `encerrado`, o envio do desativado. */
	enviar_lead_pela_distribuicao: z.object({
		envioId: z.string(),
		corretorId: z.string(),
		corretorNome: z.string(),
		expiraEm: z.string(),
		prazoMinutos: z.number(),
		tentativa: z.number(),
		doLink: z.boolean(),
		encerrado: z.string().optional(),
	}),
	devolver_lead_a_gerente: z.object({ tentativas: z.number(), encerrado: z.string().optional() }),
	/** `minutos`: os minutos do horário desde o aceite, quando a rotina viu. */
	cobrar_primeiro_contato: z.object({ envioId: z.string(), corretorId: z.string(), minutos: z.number() }),
	avisar_gerente_sem_contato: z.object({
		envioId: z.string(),
		corretorId: z.string(),
		corretorNome: z.string(),
		minutos: z.number(),
	}),
	recusar_pedido_titular: z.object({ tipo: z.string(), motivo: z.string(), email: z.string() }),
	reenviar_resposta_ao_titular: z.object({}),
	// cópia dos dados (LGPD, entrega 2) — só contagens; o conteúdo e os links nunca entram
	gerar_copia_do_titular: z.object({ secoes: z.number(), arquivos: z.number(), faltaram: z.number() }),
	reenviar_link_da_copia: z.object({ regerada: z.boolean(), envio: z.string() }),
	registrar_link_copiado: z.object({}),
	expirar_copia_do_titular: z.object({}),
} as const

export type AcaoAuditada = keyof typeof DADOS_POR_ACAO

export type DadosDe<A extends AcaoAuditada> = z.infer<(typeof DADOS_POR_ACAO)[A]>

export function ehAcaoAuditada(acao: string): acao is AcaoAuditada {
	return Object.hasOwn(DADOS_POR_ACAO, acao)
}
