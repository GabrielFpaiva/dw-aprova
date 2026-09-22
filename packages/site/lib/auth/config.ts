/**
 * O segundo fator (TOTP) está desligado por decisão de produto, por enquanto: o Hub entra só
 * com e-mail e senha. Para religar, defina `NEXT_PUBLIC_EXIGIR_2FA=true` — o login, o guard
 * de `(protegido)` e o convite voltam a exigir o enroll e o código de 6 dígitos.
 */
export const EXIGIR_2FA = process.env.NEXT_PUBLIC_EXIGIR_2FA === 'true'
