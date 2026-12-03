import { FormControl } from '@angular/forms';

import { isStrongPassword, strongPassword } from './password';
import { normalizePhone } from './phone';

describe('normalizePhone', () => {
  it('cleans separators and keeps the + prefix', () => {
    expect(normalizePhone('0722 123 456')).toBe('0722123456');
    expect(normalizePhone('+40 (722) 123.456')).toBe('+40722123456');
    expect(normalizePhone('0722-123-456')).toBe('0722123456');
  });

  it('rejects anything that is not a phone number', () => {
    for (const bad of ['', 'abc', '12345', '0722 12x 456', '+', '00000000000000000000', '<script>alert(1)</script>', 123456789, null, undefined]) {
      expect(normalizePhone(bad)).withContext(String(bad)).toBeNull();
    }
  });

  it('rejects an input far longer than any number', () => {
    expect(normalizePhone(' '.repeat(40) + '0722123456')).toBeNull();
  });
});

describe('password rule', () => {
  it('needs 8+ characters with upper, lower, digit and a special character', () => {
    expect(isStrongPassword('Munte#2026')).toBeTrue();
    for (const weak of ['Mun#20', 'munte#2026', 'MUNTE#2026', 'Munte2026x', 'Munte#', '']) {
      expect(isStrongPassword(weak)).withContext(weak).toBeFalse();
    }
  });

  it('is capped, so an enormous password cannot be used to slow the server down', () => {
    expect(isStrongPassword('Aa1#' + 'x'.repeat(200))).toBeFalse();
  });

  it('is the same rule the form validator applies, and an empty field stays valid for it', () => {
    expect(strongPassword()(new FormControl('Munte#2026'))).toBeNull();
    expect(strongPassword()(new FormControl('slaba'))).toEqual({ passwordStrength: true });
    expect(strongPassword()(new FormControl(''))).toBeNull();
  });
});
