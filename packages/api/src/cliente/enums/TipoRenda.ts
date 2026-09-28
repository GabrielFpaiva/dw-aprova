/**
 * Como a DW fala da renda (ata de 22/09): formal (contracheque), informal, ou as duas. Substitui o
 * `CLT`/`AUTONOMO` da jornada (spec `2026-09-28-documentos-em-duas-levas-design.md`).
 */
export enum TipoRenda {
	FORMAL = 'FORMAL',
	INFORMAL = 'INFORMAL',
	FORMAL_E_INFORMAL = 'FORMAL_E_INFORMAL',
}
