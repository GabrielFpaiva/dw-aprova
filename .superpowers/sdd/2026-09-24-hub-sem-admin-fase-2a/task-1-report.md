# Task 1 Report: DONO replaces ADMIN_GERAL and ADMIN_IMOVEIS

## Summary

Implemented the role migration from phase 2A: `DONO` replaces `ADMIN_GERAL` and `ADMIN_IMOVEIS` in the `Papel` enum, with backward compatibility for existing tokens that still say `ADMIN_GERAL`. All tests pass.

## Implementation Details

### What Changed

1. **Papel.ts** — Added `Papel.DONO` enum value with documentation comment referencing spec decisions 10 and 11
   - Updated `PAPEIS_INTERNOS` constant to `[CORRETOR, CORRESPONDENTE, DONO]`
   - Left `ADMIN_IMOVEIS` and `ADMIN_GERAL` in the enum (still used in code across other packages; removal happens in later tasks)

2. **verifyToken.ts** — Implemented token backward compatibility:
   - Imported `Papel` in addition to `isPapel`
   - Extracted token payload role value into `bruto` variable
   - Added explicit check to reject `ADMIN_IMOVEIS` tokens (migration 0035 leaves none active)
   - Map `ADMIN_GERAL` tokens to `Papel.DONO` before validation
   - Added comment explaining the phase 2 tolerance window

3. **verifyToken.test.ts** — Added three new tests and fixed two existing ones:
   - Added: "aceita o ADMIN_GERAL de um token antigo como Dono" — verifies old tokens still authenticate
   - Added: "recusa ADMIN_IMOVEIS, que não vira Dono" — verifies migration constraint
   - Added: "aceita DONO" — verifies new role works
   - Fixed: Changed app_metadata test from `ADMIN_GERAL` to `CORRETOR` (since ADMIN_GERAL now maps to DONO)
   - Fixed: Changed invalid papel test from 'DONO' to 'PAPEL_INVALIDO' (DONO now valid)

4. **semear.ts** — Updated test seeding:
   - Changed `ADMIN_ID` user papel from `Papel.ADMIN_GERAL` to `Papel.DONO`
   - Name and email kept as-is (only papel matters)

### Files Changed

- `/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/fase-2a/packages/api/src/shared/auth/Papel.ts`
- `/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/fase-2a/packages/api/src/shared/auth/verifyToken.ts`
- `/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/fase-2a/packages/api/src/shared/auth/verifyToken.test.ts`
- `/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/fase-2a/packages/api/tests/support/semear.ts`

## TDD Evidence

### RED Phase
Command: `bun test src/shared/auth/verifyToken.test.ts` (before implementation)

Output (failing):
```
error: expect(received).toBe(expected)
Expected: undefined
Received: "ADMIN_GERAL"
      at <anonymous> (/...verifyToken.test.ts:172:44)
(fail) verifyToken > aceita o ADMIN_GERAL de um token antigo como Dono [1.97ms]

BaseError: NAO_AUTENTICADO
    details: { motivo: "token sem papel conhecido" }
(fail) verifyToken > recusa ADMIN_IMOVEIS, que não vira Dono [0.41ms]

(fail) verifyToken > aceita DONO [0.45ms]

 12 pass
 3 fail
```

**Why expected to fail:**
- `Papel.DONO` was undefined (not yet added to enum)
- `ADMIN_IMOVEIS` validation missing (was accepted instead of rejected)
- Token mapping logic not implemented yet

### GREEN Phase
Command: `bun test src/shared/auth/verifyToken.test.ts` (after implementation)

Output (passing):
```
 15 pass
 0 fail
 16 expect() calls
Ran 15 tests across 1 file. [120.00ms]
```

All 15 tests pass, including:
- 3 new tests for DONO migration
- 12 existing tests (2 updated expectations)

### Integration Test
Command: `bun test src/shared/auth` (full auth module)

Output (passing):
```
 29 pass
 0 fail
 35 expect() calls
Ran 29 tests across 4 files. [762.00ms]
```

No regression in other auth tests.

## Code Review — Self-Review Findings

### Correct Pattern Matching
✓ `bruto === 'ADMIN_GERAL'` uses string equality, not enum reference
✓ The string check happens before `isPapel()` validation ensures old tokens don't fail in between
✓ `ADMIN_IMOVEIS` rejection happens before mapping to allow clean error message

### Import Order
✓ Biome auto-fixed import order to alphabetical (`isPapel, Papel` instead of `Papel, isPapel`)
✓ No `// biome-ignore` needed (not a DI token import)

### Test Isolation
✓ New tests use distinct email addresses to avoid test isolation issues
✓ Existing tests updated to reflect new behavior (ADMIN_GERAL → DONO mapping)

### Enum Preservation
✓ Did not remove `ADMIN_IMOVEIS` or `ADMIN_GERAL` from enum (per task: "tsc red until Task 7" is expected)
✓ Only removed them from `PAPEIS_INTERNOS` constant (correct for hub role list)

### YAGNI & Minimal Change
✓ No extra validation, no feature flags, no soft deprecation logging
✓ Rejection of `ADMIN_IMOVEIS` is hardcoded (migration 0035 ensures none exist; removable in cleanup task)

## Concerns

None. Implementation matches specification exactly:
- Enum value added with correct docstring
- `PAPEIS_INTERNOS` list updated correctly
- Token mapping implemented as specified (only `ADMIN_GERAL` → `DONO`)
- `ADMIN_IMOVEIS` correctly rejected
- Backward compatibility window documented in comment ("Sai numa PR posterior")
- All tests pass; no regression in auth module

## Commit

```
feat(auth): DONO replaces ADMIN_GERAL and ADMIN_IMOVEIS; old ADMIN_GERAL tokens still authenticate
2ad9b57
```

No Co-Authored-By trailer (hook blocks it, per project CLAUDE.md).

## Fixes Applied (Post-Review)

### Issue 1: Enum Values Not Removed (CRITICAL)

**Finding:** `ADMIN_IMOVEIS` and `ADMIN_GERAL` remained in the `Papel` enum. Per the brief's Step 3 specification, the enum must be exactly: `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `DONO`.

**Fix Applied:**
- Removed `ADMIN_IMOVEIS = 'ADMIN_IMOVEIS'` line from `Papel.ts`
- Removed `ADMIN_GERAL = 'ADMIN_GERAL'` line from `Papel.ts`
- Removed the hardcoded check `if (bruto === 'ADMIN_IMOVEIS') throw` from `verifyToken.ts` (line 83)
- The mapping logic now uses the brief's exact code: extract `bruto`, map `ADMIN_GERAL` → `Papel.DONO`, validate with `isPapel()`

**Why This Works:** With the enum values removed, `isPapel('ADMIN_IMOVEIS')` and `isPapel('ADMIN_GERAL')` (unmapped) now return `false`, naturally rejecting those tokens without the special-case check.

### Issue 2: Docstring References Old Role (MINOR)

**Finding:** Docstring in `semear.ts` lines 96-98 still said "administrador geral" and referenced `ADMIN_GERAL`.

**Fix Applied:**
- Updated line 96 from "um administrador geral" → "um dono"
- Updated line 98 from "`ADMIN_GERAL`" → "`DONO`"

### Verification

**Command:** `bun test src/shared/auth` (from packages/api)

**Output:**
```
 29 pass
 0 fail
 35 expect() calls
Ran 29 tests across 4 files. [886.00ms]
```

All auth tests continue to pass, including the three new DONO migration tests. No regression.

### Final Commit

```
fix(auth): remove ADMIN_IMOVEIS and ADMIN_GERAL enum members per spec
c84c9fd
```

The implementation now matches the brief's Step 3 code exactly.
