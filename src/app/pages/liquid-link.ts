import { Directive, ElementRef, inject, input } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Router } from '@angular/router';

/**
 * Linkul dintre paginile de cont (autentificare, cont nou, parolă uitată): înainte să schimbe pagina, valul întunecat de pe
 * margine mătură peste fotografie (clasa `leaving` pe `.auth-shell`, vezi auth.motion.scss), iar pagina nouă îl trage înapoi.
 * Rămâne un link obișnuit (`href`): un clic cu Ctrl/Cmd, cu butonul din mijloc sau cu Shift îl deschide ca orice link.
 * Pe ecran îngust sau cu mișcare redusă nu e nicio mătură, deci se schimbă direct pagina.
 */
@Directive({
  selector: 'a[liquidLink]',
  standalone: true,
  host: { '[attr.href]': 'liquidLink()', '(click)': 'go($event)' },
})
export class LiquidLink {
  readonly liquidLink = input.required<string>();

  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Cât ține mătura (auth.motion.scss: sheet-cover 0.7s); pagina se schimbă când s-a terminat */
  private static readonly SWEEP_MS = 700;

  go(event: MouseEvent): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();

    const url = this.liquidLink();
    const shell = this.el.nativeElement.closest('.auth-shell');
    const sweeps = this.doc.defaultView?.matchMedia('(min-width: 1025px) and (prefers-reduced-motion: no-preference)').matches;
    if (!shell || !sweeps) {
      void this.router.navigateByUrl(url);
      return;
    }
    if (shell.classList.contains('leaving')) return;

    shell.classList.add('leaving');
    setTimeout(() => void this.router.navigateByUrl(url), LiquidLink.SWEEP_MS);
  }
}
