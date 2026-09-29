/**
 * A capa do empreendimento na B10 (anexo B, item 63). A API assina a imagem de novo a cada leitura
 * (`assinarCapa`, válida por 1 h), e cada URL nova fazia o navegador baixar e redesenhar a mesma
 * capa. A tela guarda a primeira URL do empreendimento por metade da validade, com folga.
 */
export const VALIDADE_DA_CAPA_MS = 30 * 60_000

export interface CapaNaTela {
	empreendimentoId: string
	url: string | null
	desde: number
}

export function capaQueFica(
	anterior: CapaNaTela | null,
	lida: { empreendimentoId: string; url: string | null },
	agora: number,
): CapaNaTela {
	const fica =
		anterior !== null &&
		anterior.empreendimentoId === lida.empreendimentoId &&
		anterior.url !== null &&
		lida.url !== null &&
		agora - anterior.desde <= VALIDADE_DA_CAPA_MS
	return fica ? anterior : { ...lida, desde: agora }
}
