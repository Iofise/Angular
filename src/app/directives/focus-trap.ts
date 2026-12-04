import { DOCUMENT } from '@angular/common';
import { AfterViewInit, Directive, ElementRef, OnDestroy, inject } from '@angular/core';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Pentru ferestrele proprii (role="dialog"): la deschidere focusul intră în fereastră, Tab și Shift+Tab rămân înăuntru,
 * iar la închidere focusul se întoarce la butonul care a deschis-o. Fundalul îl scoate din navigare pagina, cu `inert`.
 */
@Directive({
  selector: '[appFocusTrap]',
  standalone: true,
  host: { tabindex: '-1', '(keydown)': 'onKeydown($event)' },
})
export class FocusTrap implements AfterViewInit, OnDestroy {
  private el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private doc = inject(DOCUMENT);
  private opener = this.doc.activeElement as HTMLElement | null;

  ngAfterViewInit(): void {
    // Fereastra însăși primește focusul: cititorul de ecran îi spune titlul, iar Tab merge la primul câmp
    this.el.focus({ preventScroll: true });
  }

  ngOnDestroy(): void {
    if (this.opener?.isConnected) this.opener.focus({ preventScroll: true });
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const items = [...this.el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => item.offsetParent !== null);
    if (!items.length) return event.preventDefault();

    const first = items[0];
    const last = items[items.length - 1];
    const active = this.doc.activeElement;
    if (event.shiftKey && (active === first || active === this.el)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
