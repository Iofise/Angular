import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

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

    const valid =
      value.length >= 8 &&
      /[A-Z]/.test(value) &&
      /[a-z]/.test(value) &&
      /[0-9]/.test(value) &&
      /[^A-Za-z0-9]/.test(value);

    return valid ? null : { passwordStrength: true };
  };
}
