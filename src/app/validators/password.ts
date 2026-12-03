import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Textul regulii, afișat lângă câmpurile de parolă. */
export const PASSWORD_RULE = 'Minimum 8 caractere, cu literă mare, literă mică, cifră și un caracter special.';

/**
 * Parola trebuie să aibă minimum 8 caractere, literă mare, literă mică, cifră și caracter special.
 * Câmpul gol e valid: obligativitatea o decide `Validators.required`, unde e cazul
 * (în panoul de cont, parola rămâne goală dacă nu o schimbi).
 */
export function strongPassword(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value: string = control.value;
    if (!value) return null;

    return isStrongPassword(value) ? null : { passwordStrength: true };
  };
}

/** Aceeași regulă o aplică și serverul (src/api), ca să nu poată fi ocolită din browser. */
export function isStrongPassword(value: string): boolean {
  return (
    value.length >= 8 &&
    value.length <= 128 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value) &&
    /[^A-Za-z0-9]/.test(value)
  );
}
